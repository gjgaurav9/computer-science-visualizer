/**
 * NodeHost (SPEC §4.4, §6 S2/S3/S4/S6) — Agent A.
 *
 * Model: libuv phase ring  timers → pending → poll → check → close.
 *  - process.nextTick has its OWN queue, drained BEFORE the microtask (Promise
 *    job) queue at every checkpoint.
 *  - drainMode (the headline version flag):
 *      'per-callback' (Node ≥11, nodeVersion '18'): drain nextTick + microtasks
 *        after EACH callback within a phase.
 *      'per-phase'    (Node <11, nodeVersion '10'): drain only after the whole
 *        phase's callbacks have run. → S2 differs by version.
 *  - Timers run on the virtual clock; Node's minimum delay is 1ms (libuv), so
 *    setTimeout(fn,0) → 1ms. No 4ms nested clamp (that's browser-only).
 *  - APIs: setTimeout/setInterval/clear*, queueMicrotask, process.nextTick,
 *    setImmediate, and a simulated fs.readFile(path, cb) that completes in the
 *    poll phase. No requestAnimationFrame/document → real ReferenceError.
 */

import type { QuickJSHandle } from 'quickjs-emscripten'
import type { EngineCtx, Host, QueuedTask } from './types'
import { drainMicrotasks, floodStop, stop } from './shared'

export type DrainMode = 'per-callback' | 'per-phase'

const NODE_MIN_DELAY = 1 // libuv timer minimum (keeps S6 <4ms true)

export class NodeHost implements Host {
  readonly kind = 'node' as const

  private nextTickQueue: { id: string; cb: QuickJSHandle; label: string }[] = []
  /** check-phase queue (setImmediate). */
  private checkQueue: QueuedTask[] = []
  /** poll-phase queue (completed I/O callbacks, e.g. fs.readFile). */
  private pollQueue: QueuedTask[] = []
  /** Pending simulated I/O whose completion lands in the next poll phase. */
  private pendingIo: { run: () => void }[] = []

  private drainMode: DrainMode

  constructor(drainMode: DrainMode = 'per-callback') {
    this.drainMode = drainMode
  }

  install(ctx: EngineCtx): void {
    const { vm, emitter, clock } = ctx

    const addTimer = (handles: QuickJSHandle[], kind: 'timeout' | 'interval') => {
      const cbH = handles[0]
      if (!vm.isFunction(cbH)) return undefined
      const requested = vm.asNumber(handles[1], 0)
      const effective = Math.max(NODE_MIN_DELAY, requested)
      const id = emitter.nextId('webapi-')
      const line = vm.currentLine
      emitter.emit({
        t: 'WEBAPI_ADD',
        id,
        kind,
        label: kind === 'timeout' ? `setTimeout ${effective}ms` : `setInterval ${effective}ms`,
        line,
        delayMs: effective,
      })
      const cb = cbH.dup()
      clock.add({
        id,
        due: clock.now + effective,
        requestedDelay: requested,
        effectiveDelay: effective,
        intervalMs: kind === 'interval' ? effective : undefined,
        line,
        kind,
        run: () => {
          const err = vm.callCallback(cb)
          if (kind === 'timeout') cb.dispose()
          if (err.error) {
            emitter.emit({ t: 'RUNTIME_ERROR', message: err.error, line: err.errorLine })
            ctx.aborted = true
          }
          if (vm.interrupted) floodStop(ctx)
        },
      })
      return id
    }

    vm.defineRawFn('setTimeout', (h) => addTimer(h, 'timeout'))
    vm.defineRawFn('setInterval', (h) => addTimer(h, 'interval'))
    vm.defineRawFn('clearTimeout', (h) => this.clearTimer(ctx, vm.asString(h[0])))
    vm.defineRawFn('clearInterval', (h) => this.clearTimer(ctx, vm.asString(h[0])))

    // setImmediate → check phase.
    vm.defineRawFn('setImmediate', (h) => {
      const cbH = h[0]
      if (!vm.isFunction(cbH)) return undefined
      const id = emitter.nextId('webapi-')
      emitter.emit({ t: 'WEBAPI_ADD', id, kind: 'timeout', label: 'setImmediate', line: vm.currentLine })
      const cb = cbH.dup()
      const taskId = emitter.nextId('task-')
      emitter.emit({ t: 'TASK_ENQUEUE', id: taskId, label: 'setImmediate callback', fromWebApi: id })
      this.checkQueue.push({ id: taskId, label: 'setImmediate callback', cb, fromWebApi: id })
      return undefined
    })

    // process.nextTick → its own queue (drained before microtasks).
    vm.defineRawFn('process.nextTick', (h) => {
      const cbH = h[0]
      if (!vm.isFunction(cbH)) return undefined
      const id = emitter.nextId('nexttick-')
      emitter.emit({ t: 'NEXTTICK_ENQUEUE', id, label: 'process.nextTick callback' })
      this.nextTickQueue.push({ id, cb: cbH.dup(), label: 'nextTick' })
      return undefined
    })

    // queueMicrotask → genuine engine microtask via Promise.resolve().then.
    vm.defineRawFn('queueMicrotask', (h) => {
      const cbH = h[0]
      if (!vm.isFunction(cbH)) return undefined
      this.scheduleMicrotaskViaPromise(ctx, cbH)
      return undefined
    })

    // Simulated fs.readFile(path, cb): completes in the NEXT poll phase, cb
    // invoked with (null, "<contents of path>"). Fully in-process (no real fs).
    vm.defineRawFn('fs.readFile', (h) => {
      const path = vm.asString(h[0], '<file>')
      const cbH = h[1]
      if (!vm.isFunction(cbH)) return undefined
      const id = emitter.nextId('webapi-')
      emitter.emit({ t: 'WEBAPI_ADD', id, kind: 'fetch', label: `fs.readFile ${path}`, line: vm.currentLine })
      const cb = cbH.dup()
      this.pendingIo.push({
        run: () => {
          emitter.emit({ t: 'WEBAPI_DONE', id })
          const taskId = emitter.nextId('task-')
          emitter.emit({ t: 'TASK_ENQUEUE', id: taskId, label: 'fs.readFile callback', fromWebApi: id })
          this.pollQueue.push({
            id: taskId,
            label: 'fs.readFile callback',
            cb,
            args: [null, `contents of ${path}`],
            fromWebApi: id,
          })
        },
      })
      return undefined
    })
  }

  private microHelperReady = false
  private scheduleMicrotaskViaPromise(ctx: EngineCtx, cbH: QuickJSHandle): void {
    const { vm } = ctx
    if (!this.microHelperReady) {
      vm.evalMain(
        `globalThis.__rl_queueMicrotask = function (cb) { Promise.resolve().then(function () { cb(); }); };`,
      )
      this.microHelperReady = true
    }
    const c = vm.ctx
    const helper = c.getProp(c.global, '__rl_queueMicrotask')
    const r = c.callFunction(helper, c.undefined, cbH)
    helper.dispose()
    if (r.error) r.error.dispose()
    else r.value.dispose()
  }

  private clearTimer(ctx: EngineCtx, id: string): void {
    if (ctx.clock.has(id)) {
      ctx.clock.clear(id)
      ctx.emitter.emit({ t: 'WEBAPI_DONE', id })
    }
  }

  /**
   * Node checkpoint: drain the nextTick queue fully, then microtasks; repeat
   * until BOTH are empty (a microtask may schedule a nextTick and vice-versa).
   */
  private checkpoint(ctx: EngineCtx, why: string): void {
    if (ctx.aborted) return
    const { emitter } = ctx
    while (!ctx.aborted && (this.nextTickQueue.length > 0 || ctx.vm.hasPendingJob())) {
      if (this.nextTickQueue.length > 0) {
        emitter.emit({
          t: 'LOOP_TICK',
          phase: 'drain-micro',
          why: `${why}: drain process.nextTick queue first (Node runs nextTick before Promise jobs)`,
        })
        this.drainNextTicks(ctx)
      }
      if (ctx.aborted) return
      if (ctx.vm.hasPendingJob()) {
        emitter.emit({ t: 'LOOP_TICK', phase: 'drain-micro', why: `${why}: drain microtasks (Promise jobs)` })
        drainMicrotasks(ctx)
      }
    }
  }

  private drainNextTicks(ctx: EngineCtx): void {
    const { emitter, vm } = ctx
    // nextTick callbacks can themselves schedule more nextTicks → drain to empty.
    while (this.nextTickQueue.length > 0 && !ctx.aborted) {
      if (ctx.budget.remaining-- <= 0) {
        stop(ctx, 'nextTick')
        return
      }
      const item = this.nextTickQueue.shift()!
      emitter.emit({ t: 'NEXTTICK_DEQUEUE', id: item.id })
      const err = vm.callCallback(item.cb)
      item.cb.dispose()
      if (err.error) {
        emitter.emit({ t: 'RUNTIME_ERROR', message: err.error, line: err.errorLine })
        ctx.aborted = true
        return
      }
      if (vm.interrupted) {
        floodStop(ctx)
        return
      }
    }
  }

  runLoop(ctx: EngineCtx): void {
    const { emitter } = ctx

    // After the top-level script: the first checkpoint (nextTick → micro).
    this.checkpoint(ctx, 'script finished')

    // libuv phase ring.
    while (!ctx.aborted) {
      if (ctx.budget.remaining <= 0) {
        stop(ctx, 'phase')
        break
      }
      const hasTimer = ctx.clock.size > 0
      const hasImmediate = this.checkQueue.length > 0
      const hasIo = this.pendingIo.length > 0 || this.pollQueue.length > 0
      if (!hasTimer && !hasImmediate && !hasIo) {
        emitter.emit({ t: 'LOOP_TICK', phase: 'idle', why: 'no timers, immediates, or I/O pending → event loop exits' })
        break
      }

      // ── timers phase ──
      this.runTimersPhase(ctx)
      if (ctx.aborted) break

      // ── pending callbacks phase (we don't model deferred system errors) ──
      emitter.emit({ t: 'PHASE_ENTER', phase: 'pending' })

      // ── poll phase: complete pending I/O, then run poll callbacks ──
      this.runPollPhase(ctx)
      if (ctx.aborted) break

      // ── check phase: setImmediate ──
      this.runCheckPhase(ctx)
      if (ctx.aborted) break

      // ── close phase (no close handles modelled) ──
      emitter.emit({ t: 'PHASE_ENTER', phase: 'close' })
    }

    this.disposeRetained()
  }

  private runTimersPhase(ctx: EngineCtx): void {
    const { clock, emitter } = ctx
    emitter.emit({ t: 'PHASE_ENTER', phase: 'timers' })
    // Advance virtual time to the soonest timer if none are due yet but exist.
    if (clock.size > 0 && clock.dueNow().length === 0) {
      emitter.emit({ t: 'LOOP_TICK', phase: 'check-stack', why: 'timers phase: advance virtual time to soonest timer deadline' })
      clock.advanceToNext()
    }
    const due = clock.dueNow()
    for (const timer of due) {
      if (ctx.aborted) return
      if (ctx.budget.remaining-- <= 0) return stop(ctx, 'timer')
      emitter.emit({ t: 'WEBAPI_DONE', id: timer.id })
      emitter.emit({ t: 'LOOP_TICK', phase: 'run-task', why: `timers phase: run due timer callback (${timer.kind})` })
      timer.run()
      if (timer.intervalMs != null && !ctx.aborted) clock.rearm(timer)
      else clock.clear(timer.id)
      if (this.drainMode === 'per-callback') {
        this.checkpoint(ctx, 'Node ≥11 drains nextTick+microtasks after EACH timer callback')
      }
    }
    if (this.drainMode === 'per-phase' && due.length > 0) {
      this.checkpoint(ctx, 'Node <11 drains microtasks once after the WHOLE timers phase')
    }
  }

  private runPollPhase(ctx: EngineCtx): void {
    const { emitter } = ctx
    emitter.emit({ t: 'PHASE_ENTER', phase: 'poll' })
    // Complete any pending simulated I/O → enqueue their poll callbacks.
    const io = this.pendingIo
    this.pendingIo = []
    for (const item of io) item.run()
    // Run poll callbacks.
    const cbs = this.pollQueue
    this.pollQueue = []
    for (const task of cbs) {
      if (ctx.aborted) return
      if (ctx.budget.remaining-- <= 0) return stop(ctx, 'poll')
      emitter.emit({ t: 'TASK_DEQUEUE', id: task.id })
      emitter.emit({ t: 'LOOP_TICK', phase: 'run-task', why: 'poll phase: run completed I/O callback' })
      const err = ctx.vm.callCallback(task.cb!, task.args)
      task.cb!.dispose()
      if (err.error) {
        emitter.emit({ t: 'RUNTIME_ERROR', message: err.error, line: err.errorLine })
        ctx.aborted = true
        return
      }
      if (this.drainMode === 'per-callback') this.checkpoint(ctx, 'after poll callback')
    }
    if (this.drainMode === 'per-phase' && cbs.length > 0) this.checkpoint(ctx, 'after poll phase')
  }

  private runCheckPhase(ctx: EngineCtx): void {
    const { emitter } = ctx
    emitter.emit({ t: 'PHASE_ENTER', phase: 'check' })
    const cbs = this.checkQueue
    this.checkQueue = []
    for (const task of cbs) {
      if (ctx.aborted) return
      if (ctx.budget.remaining-- <= 0) return stop(ctx, 'check')
      emitter.emit({ t: 'WEBAPI_DONE', id: task.fromWebApi! })
      emitter.emit({ t: 'TASK_DEQUEUE', id: task.id })
      emitter.emit({ t: 'LOOP_TICK', phase: 'run-task', why: 'check phase: run setImmediate callback' })
      const err = ctx.vm.callCallback(task.cb!)
      task.cb!.dispose()
      if (err.error) {
        emitter.emit({ t: 'RUNTIME_ERROR', message: err.error, line: err.errorLine })
        ctx.aborted = true
        return
      }
      if (this.drainMode === 'per-callback') this.checkpoint(ctx, 'after setImmediate callback')
    }
    if (this.drainMode === 'per-phase' && cbs.length > 0) this.checkpoint(ctx, 'after check phase')
  }

  private disposeRetained(): void {
    for (const t of this.checkQueue) t.cb?.dispose()
    for (const t of this.pollQueue) t.cb?.dispose()
    for (const n of this.nextTickQueue) n.cb.dispose()
    this.checkQueue = []
    this.pollQueue = []
    this.nextTickQueue = []
  }
}
