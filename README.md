# timing-wheel-ts
> 本项目仅供本人学习练习，**不建议在生产环境中使用**

实现一个可用于后端任务调度的时间轮（Timing Wheel），支持一次性任务、可取消、长延时（跨圈）与周期任务。

## 功能需求

- [x] `start()` / `stop()`：启动与停止时间轮
- [x] `schedule(delayMs, opts?)`：一次性延时任务
- [x] `scheduleAt(timestampMs, opts?)`：绝对时间触发
- [x] `scheduleEvery(intervalMs, opts?)`：周期任务（支持 `maxRuns` 与 `startInMs`）
- [x] `cancel(id)`：取消任务
- [x] `size()`：当前待执行任务数量（包含周期任务的后续轮次）

时间轮需支持：
- 配置 `tickMs`（刻度毫秒）与 `wheelSize`（槽位数量）
- 通过 `rounds` 计数处理超过一圈的延迟
- 通过构造参数注入 `execute(taskId)` 回调，触发时调用
- 允许时间精度抖动在一个 tick 内

## API 设计

```ts
export type TaskId = string;

export interface TimingWheelOptions {
  tickMs: number;
  wheelSize: number;
  now?: () => number;
  execute: (taskId: TaskId) => void;
}

export class TimingWheel {
  constructor(options: TimingWheelOptions);
  start(): void;
  stop(): void;

  schedule(delayMs: number, opts?: { id?: string }): TaskId;
  scheduleAt(timestampMs: number, opts?: { id?: string }): TaskId;
  scheduleEvery(
    intervalMs: number,
    opts?: { id?: string; startInMs?: number; maxRuns?: number }
  ): TaskId;

  cancel(id: TaskId): boolean;
  size(): number;
}
```

## 开发指南

- 克隆或创建仓库后安装依赖：
  ```bash
  pnpm i
  ```

- 运行测试：
  ```bash
  pnpm test
  ```
  初次运行会失败，因为核心算法尚未实现（`src/timing-wheel.ts` 中的 TODO）。

- 实现提示：
  - 使用 `setInterval` 作为 tick 驱动（测试中用 fake timers 控制）
  - 数据结构建议：
    - `slots: Map<number, Bucket>` 或 `Array<Bucket>`（每个 slot 存放待触发的任务）
    - `Bucket` 中保存任务实体（包含 `id`, `rounds`, 以及周期任务的间隔与剩余次数）
    - 一个全局 `id -> TaskMeta` 映射，用于取消、统计与重复调度
  - 每次 tick：
    - 移动指针到下一个 slot
    - 对当前 slot 的任务：
      - 如果 `rounds > 0`，将 `rounds--` 后放回当前 slot
      - 如果 `rounds == 0`，执行并移除
      - 周期任务在执行完后重新计算目标槽位与 `rounds` 再次入轮
  - 长延时：
    - 计算 delay 对应的 `ticks = ceil(delayMs / tickMs)`
    - `targetIndex = (currentIndex + ticks) % wheelSize`
    - `rounds = floor(ticks / wheelSize)`
  - 允许实际触发时间相对期望时间有 ≤ 1 tick 的误差

## 验收标准
- `pnpm test` 全部通过
- 实现具备可读性与必要注释
- 复杂部分（如 rounds 处理、周期任务）覆盖单测

## 进阶（可选）
- 提供 HTTP API 和简单演示 CLI
- 增加持久化与重启恢复
- 实现分层时间轮优化超长延迟