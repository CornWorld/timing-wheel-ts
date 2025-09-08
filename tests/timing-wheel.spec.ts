import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { TimingWheel } from '../src/timing-wheel';

describe('TimingWheel', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('executes one-shot tasks approximately on time (<= 1 tick drift)', () => {
    const tickMs = 50;
    const wheelSize = 64;

    const executed: Array<{ id: string; at: number; due: number }> = [];
    const tw = new TimingWheel({
      tickMs,
      wheelSize,
      execute: (id) => executed.push({ id, at: Date.now(), due: dueTime }),
    });

    // schedule a task with delay 120ms
    tw.start();
    const start = Date.now();
    const delay = 120;
    const dueTime = start + delay;
    const id = tw.schedule(delay);

    // advance time to just before due
    vi.advanceTimersByTime(100);
    expect(executed.length).toBe(0);

    // advance to beyond due and within one tick
    vi.advanceTimersByTime(50);

    expect(executed.length).toBe(1);
    expect(executed[0].id).toBe(id);
    const drift = Math.abs(executed[0].at - executed[0].due);
    expect(drift).toBeLessThanOrEqual(tickMs);
  });

  it('supports cancel()', () => {
    const tw = new TimingWheel({
      tickMs: 100,
      wheelSize: 32,
      execute: () => {},
    });
    tw.start();
    const id = tw.schedule(250);
    expect(tw.size()).toBe(1);

    const ok = tw.cancel(id);
    expect(ok).toBe(true);
    expect(tw.size()).toBe(0);

    vi.advanceTimersByTime(1000);
    // should never run
  });

  it('supports long delays beyond one full rotation using rounds', () => {
    const tickMs = 100;
    const wheelSize = 10; // one rotation = 1000ms
    const executed: string[] = [];

    const tw = new TimingWheel({
      tickMs,
      wheelSize,
      execute: (id) => executed.push(id),
    });

    tw.start();
    const id = tw.schedule(2400); // 2.4 rotations
    expect(tw.size()).toBe(1);

    // advance one rotation
    vi.advanceTimersByTime(1000);
    expect(executed).toEqual([]);

    // advance second rotation
    vi.advanceTimersByTime(1000);
    expect(executed).toEqual([]);

    // advance the remainder
    vi.advanceTimersByTime(500);
    expect(executed).toEqual([id]);
    expect(tw.size()).toBe(0);
  });

  it('executes multiple tasks scheduled to the same slot in FIFO of due tick', () => {
    const tickMs = 50;
    const wheelSize = 16;

    const executed: string[] = [];
    const tw = new TimingWheel({
      tickMs,
      wheelSize,
      execute: (id) => executed.push(id),
    });

    tw.start();
    const a = tw.schedule(100);
    const b = tw.schedule(100);
    const c = tw.schedule(100);

    vi.advanceTimersByTime(100 + tickMs);
    expect(executed).toEqual([a, b, c]);
  });

  it('supports periodic tasks with maxRuns', () => {
    const tickMs = 50;
    const wheelSize = 32;

    const executed: string[] = [];
    const tw = new TimingWheel({
      tickMs,
      wheelSize,
      execute: (id) => executed.push(id),
    });

    tw.start();
    const id = tw.scheduleEvery(120, { maxRuns: 3 });

    // after 3 intervals (+ allowance)
    vi.advanceTimersByTime(120 + tickMs);
    vi.advanceTimersByTime(120 + tickMs);
    vi.advanceTimersByTime(120 + tickMs);

    expect(executed.filter((x) => x === id).length).toBe(3);
    // should be removed after maxRuns reached
    expect(tw.size()).toBe(0);
  });

  it('can start periodic later using startInMs and then respect interval', () => {
    const tickMs = 50;
    const wheelSize = 32;

    const stamps: number[] = [];
    const tw = new TimingWheel({
      tickMs,
      wheelSize,
      execute: () => stamps.push(Date.now()),
    });

    tw.start();
    const start = Date.now();
    tw.scheduleEvery(200, { startInMs: 500, maxRuns: 3 });

    vi.advanceTimersByTime(500 + tickMs); // first fire around start + 500
    expect(stamps.length).toBe(1);
    const first = stamps[0];
    expect(Math.abs(first - (start + 500))).toBeLessThanOrEqual(tickMs);

    vi.advanceTimersByTime(200 + tickMs);
    expect(stamps.length).toBe(2);

    vi.advanceTimersByTime(200 + tickMs);
    expect(stamps.length).toBe(3);

    // no more runs
    vi.advanceTimersByTime(1000);
    expect(stamps.length).toBe(3);
  });

  it('allows canceling a periodic task mid-way', () => {
    const tw = new TimingWheel({
      tickMs: 100,
      wheelSize: 16,
      execute: () => {},
    });
    tw.start();
    const id = tw.scheduleEvery(150, { maxRuns: 10 });

    vi.advanceTimersByTime(400); // should have fired ~2-3 times by now if implemented
    const ok = tw.cancel(id);
    expect(ok).toBe(true);
    expect(tw.size()).toBe(0);

    vi.advanceTimersByTime(2000); // ensure no more runs
  });

  it('size() reflects pending tasks count', () => {
    const tw = new TimingWheel({
      tickMs: 50,
      wheelSize: 8,
      execute: () => {},
    });
    tw.start();

    const a = tw.schedule(1000);
    const b = tw.schedule(10);
    const c = tw.scheduleEvery(200, { maxRuns: 2 });

    expect(tw.size()).toBe(3);

    vi.advanceTimersByTime(20 + 50);
    // 'b' executed
    expect(tw.size()).toBe(2);

    vi.advanceTimersByTime(200 + 50);
    // periodic first run done, but still 1 remaining -> still counted
    expect(tw.size()).toBe(2);

    vi.advanceTimersByTime(200 + 50);
    // periodic finished
    expect(tw.size()).toBe(1);

    vi.advanceTimersByTime(1000 + 50);
    // 'a' executed
    expect(tw.size()).toBe(0);

    // cleanup
    vi.advanceTimersByTime(1000);
  });
});

// 追加：更严格但“绝对正确”的用例，用于暴露隐藏问题
describe('TimingWheel - additional correctness', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('cancel is idempotent and returns false for unknown or already-removed ids', () => {
    const tw = new TimingWheel({
      tickMs: 50,
      wheelSize: 8,
      execute: () => {},
    });
    tw.start();

    // unknown id should be harmless and return false
    expect(tw.cancel('non-existent-id')).toBe(false);

    // cancel twice => second time returns false
    const id = tw.schedule(100);
    expect(tw.cancel(id)).toBe(true);
    expect(tw.cancel(id)).toBe(false);

    // after it has executed, cancel should also return false
    const id2 = tw.schedule(50);
    vi.advanceTimersByTime(50 + 50);
    expect(tw.cancel(id2)).toBe(false);
  });

  it('scheduleEvery with startInMs<=0 fires on next tick (not after a full rotation)', () => {
    const tickMs = 100;
    const wheelSize = 8;

    const stamps: number[] = [];
    const tw = new TimingWheel({
      tickMs,
      wheelSize,
      execute: () => stamps.push(Date.now()),
    });

    tw.start();
    const start = Date.now();
    tw.scheduleEvery(200, { startInMs: 0, maxRuns: 1 });

    // should fire on the very next tick, not after a whole wheel rotation
    vi.advanceTimersByTime(tickMs);
    expect(stamps.length).toBe(1);
    const drift = Math.abs(stamps[0] - (start + tickMs));
    expect(drift).toBeLessThanOrEqual(tickMs);
  });

  it('periodic does not produce extra ghost executions from previous slots', () => {
    const tickMs = 100;
    const wheelSize = 4; // short wheel to expose ghosts after one full turn

    let count = 0;
    const tw = new TimingWheel({
      tickMs,
      wheelSize,
      execute: () => {
        count += 1;
      },
    });

    tw.start();
    tw.scheduleEvery(100, { maxRuns: 2 });

    // two expected runs
    vi.advanceTimersByTime(100 + tickMs);
    vi.advanceTimersByTime(100 + tickMs);
    expect(count).toBe(2);

    // advance beyond one full wheel turn to catch any ghost re-fire from the old slot
    vi.advanceTimersByTime(wheelSize * tickMs + tickMs);
    expect(count).toBe(2);
  });
});