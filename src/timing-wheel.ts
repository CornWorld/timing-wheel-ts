import { randomUUID } from 'crypto';

export type TaskId = string;

export interface TimingWheelOptions {
  tickMs: number;
  wheelSize: number;
  now?: () => number;
  execute: (taskId: TaskId) => void;
}

type BucketIndex = number;

interface BaseTask {
  id: TaskId;
  // rounds: number means how many full rotations to wait before firing inside the target slot
  rounds: number;
  // for debug / validation
  scheduledAtMs: number;
  // absolute due time (for tests/metrics)
  dueTimeMs: number;
  // bookkeeping
  canceled?: boolean;
}

interface OneShotTask extends BaseTask {
  kind: 'one-shot';
}

interface PeriodicTask extends BaseTask {
  kind: 'periodic';
  intervalMs: number;
  remainingRuns: number | 'infinite';
}

type Task = OneShotTask | PeriodicTask;

type Bucket = Map<TaskId, Task>;

export class TimingWheel {
  private readonly tickMs: number;
  private readonly wheelSize: number;
  private readonly now: () => number;
  private readonly executeCb: (taskId: TaskId) => void;

  private timer: ReturnType<typeof setInterval> | null = null;
  private currentIndex: BucketIndex = 0;
  private slots: Bucket[];
  private tasks: Map<TaskId, { slot: BucketIndex; task: Task }> = new Map();

  constructor(options: TimingWheelOptions) {
    this.tickMs = options.tickMs;
    this.wheelSize = options.wheelSize;
    this.now = options.now ?? (() => Date.now());
    this.executeCb = options.execute;

    if (this.tickMs <= 0) throw new Error('tickMs must be > 0');
    if (!Number.isInteger(this.wheelSize) || this.wheelSize <= 0) {
      throw new Error('wheelSize must be a positive integer');
    }

    // initialize empty slots
    this.slots = Array.from({ length: this.wheelSize }, () => new Map());
  }

  start(): void {
    if (this.timer) return;
    // TODO: implement ticking logic
    // Hints:
    // - use setInterval with this.tickMs
    // - on each tick, advance currentIndex and process the bucket:
    //   - if task.rounds > 0 => task.rounds-- and keep in slot
    //   - else => execute and remove; for periodic tasks, reschedule
    throw new Error('Not implemented: start()');
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  schedule(delayMs: number, opts?: { id?: string }): TaskId {
    // TODO:
    // - compute ticks = ceil(delayMs / tickMs), targetIndex & rounds
    // - create OneShotTask and put into slots[targetIndex]
    // - add to this.tasks map
    // - return id
    // edge cases: delayMs <= 0 => run on next tick
    void opts;
    void delayMs;
    throw new Error('Not implemented: schedule()');
  }

  scheduleAt(timestampMs: number, opts?: { id?: string }): TaskId {
    const delayMs = Math.max(0, timestampMs - this.now());
    return this.schedule(delayMs, opts);
  }

  scheduleEvery(
    intervalMs: number,
    opts?: { id?: string; startInMs?: number; maxRuns?: number }
  ): TaskId {
    // TODO:
    // - validate intervalMs > 0
    // - initial delay = startInMs ?? intervalMs
    // - remainingRuns = maxRuns ?? 'infinite'
    // - create PeriodicTask and put into target slot with computed rounds
    // - add to this.tasks map
    void intervalMs;
    void opts;
    throw new Error('Not implemented: scheduleEvery()');
  }

  cancel(id: TaskId): boolean {
    // TODO:
    // - lookup in this.tasks; mark canceled and remove from bucket/map
    void id;
    throw new Error('Not implemented: cancel()');
  }

  size(): number {
    // TODO:
    // - return total count of pending tasks (including periodic next runs)
    //   A simple approach: return this.tasks.size
    throw new Error('Not implemented: size()');
  }

  // ===== Helper suggestions (non-mandatory) =====
  // private placeTask(task: Task): void { ... }
  // private computePlacement(delayMs: number): { index: number; rounds: number; dueTimeMs: number } { ... }
  // private onTick(): void { ... }
}