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
    // Hints:
    // - use setInterval with this.tickMs
    // - on each tick, advance currentIndex and process the bucket:
    //   - if task.rounds > 0 => task.rounds-- and keep in slot
    //   - else => execute and remove; for periodic tasks, reschedule
    this.currentIndex = 0;
    this.timer = setInterval(() => this.onTick(), this.tickMs);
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

    const ticks = delayMs <= 0 ? 1 : Math.ceil(delayMs / this.tickMs);
    const targetIdx = (ticks + this.currentIndex) % this.wheelSize;
    const rounds = Math.floor(ticks / this.wheelSize);

    const task: OneShotTask = {
      id: opts?.id ?? randomUUID(), 
      scheduledAtMs: this.now() + delayMs,
      dueTimeMs: this.now() + ticks * this.tickMs,
      rounds,
      
      kind: 'one-shot',
    };

    this.slots[targetIdx].set(task.id, task);
    this.tasks.set(task.id, {
      slot: targetIdx,
      task
    });
    return task.id;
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

    if (intervalMs <= 0) throw new Error("intervalMs should be positive!");

    const delay = opts?.startInMs ?? intervalMs;
    const ticks = Math.ceil(delay / this.tickMs);
    const targetIdx = (ticks + this.currentIndex) % this.wheelSize;
    const rounds = Math.floor(ticks / this.wheelSize);

    const task: PeriodicTask = {
      id: opts?.id ?? randomUUID(),
      scheduledAtMs: this.now() + intervalMs,
      dueTimeMs: this.now() + ticks * this.tickMs,
      rounds,

      kind: 'periodic',
      intervalMs,
      remainingRuns: opts?.maxRuns ?? 'infinite',
    };
    this.slots[targetIdx].set(task.id, task);
    this.tasks.set(task.id, {
      slot: targetIdx,
      task
    });
    return task.id;
  }

  cancel(id: TaskId): boolean {
    // TODO:
    // - lookup in this.tasks; mark canceled and remove from bucket/map

    const {slot, task} = this.tasks.get(id)!;
    task.canceled = true;
    this.slots[slot].delete(id);
    this.tasks.delete(id);

    return true;
  }

  size(): number {
    // TODO:
    // - return total count of pending tasks (including periodic next runs)
    //   A simple approach: return this.tasks.size

    return this.tasks.size;
  }

  // ===== Helper suggestions (non-mandatory) =====
  // private placeTask(task: Task): void { ... }
  // private computePlacement(delayMs: number): { index: number; rounds: number; dueTimeMs: number } { ... }
  private onTick(): void {
    this.currentIndex = (this.currentIndex + 1) % this.wheelSize;
    const slot = this.slots[this.currentIndex];
    console.warn({idx: this.currentIndex, slot});
    for (const [, task] of slot) {
      if (task.rounds > 0) task.rounds --;
      else {
        if (task.kind === 'one-shot') {
          this.executeCb(task.id);
          slot.delete(task.id);
          this.tasks.delete(task.id);
        } else { // periodic  
          this.executeCb(task.id);
          if (task.remainingRuns === 'infinite' || task.remainingRuns - 1 > 0) {
            this.scheduleEvery(task.intervalMs, {
              id: task.id,
              maxRuns: task.remainingRuns !== 'infinite' ? task.remainingRuns - 1 : undefined
            });
          } else {
            slot.delete(task.id);
            this.tasks.delete(task.id);
          }

        }
      }
    }
  }
}