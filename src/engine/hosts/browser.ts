/**
 * BrowserHost (SPEC §4.4, §6 S1/S5/S6) — Agent A.
 *
 * Model: WHATWG event loop, simplified.
 *  - ONE macrotask (task) queue. Timers land here when due (on the virtual
 *    clock); their callbacks become tasks.
 *  - One loop turn = run one task → microtask checkpoint (drain all Promise
 *    jobs one-at-a-time) → render step (run rAF callbacks, emit RENDER_STEP).
 *  - Nested setTimeout(…,0) clamps to ≥4ms once nesting depth ≥5 (we track the
 *    depth of the currently-running timer callback and report the EFFECTIVE
 *    delay in WEBAPI_ADD.delayMs).
 *  - APIs present: console (core), setTimeout/setInterval/clear*, queueMicrotask,
 *    requestAnimationFrame, and document.getElementById('demo').addEventListener.
 *    Anything else (setImmediate, process.nextTick) is simply absent → real
 *    ReferenceError surfaces as RUNTIME_ERROR.
 */

import type { QuickJSHandle } from 'quickjs-emscripten'
import type { EngineCtx, Host, QueuedTask } from './types'
import { drainMicrotasks, floodStop, stop } from './shared'

const CLAMP_DEPTH = 5
const CLAMP_MS = 4

export class BrowserHost implements Host {
  readonly kind = 'browser' as const

  private taskQueue: QueuedTask[] = []
  /** rAF callbacks registered for the next render beat. */
  private rafCallbacks: { id: string; cb: QuickJSHandle }[] = []
  /** Registered click listeners on the demo button, by web-api id. */
  private eventListeners: { id: string; cb: QuickJSHandle; label: string }[] = []
  /** Nesting depth of the timer callback currently executing (0 = top level). */
  private currentDepth = 0
  /** Listener ids to fire (as click tasks) once the initial run settles. */
  private pendingEvents: string[]

  constructor(pendingEvents: string[] = []) {
    this.pendingEvents = [...pendingEvents]
  }

  /** Registered demo-button listeners (for the UI's simulate-event affordance). */
  registeredListeners(): { id: string; label: string }[] {
    return this.eventListeners.map(({ id, label }) => ({ id, label }))
  }

  install(ctx: EngineCtx): void {
    const { vm, emitter, clock } = ctx

    const addTimer = (handles: QuickJSHandle[], kind: 'timeout' | 'interval') => {
      const cbH = handles[0]
      if (!vm.isFunction(cbH)) return undefined
      const requested = vm.asNumber(handles[1], 0)
      const depth = this.currentDepth + 1
      let effective = Math.max(0, requested)
      if (depth >= CLAMP_DEPTH && effective < CLAMP_MS) effective = CLAMP_MS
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
        // depth captured so nested timers scheduled inside this one clamp right.
        run: () => this.runTimerCallback(ctx, cb, depth, kind),
      })
      return id
    }

    vm.defineRawFn('setTimeout', (h) => addTimer(h, 'timeout'))
    vm.defineRawFn('setInterval', (h) => addTimer(h, 'interval'))
    vm.defineRawFn('clearTimeout', (h) => {
      const id = vm.asString(h[0]) || String(vm.asNumber(h[0]))
      this.clearTimer(ctx, id)
    })
    vm.defineRawFn('clearInterval', (h) => {
      const id = vm.asString(h[0]) || String(vm.asNumber(h[0]))
      this.clearTimer(ctx, id)
    })

    // queueMicrotask → real Promise job via a resolved-then shim is not needed;
    // QuickJS has queueMicrotask? It does not by default. Provide one that
    // schedules a genuine engine microtask by resolving a promise.
    vm.defineRawFn('queueMicrotask', (h) => {
      const cbH = h[0]
      if (!vm.isFunction(cbH)) return undefined
      // Schedule a real engine job: Promise.resolve().then(cb). We do this by
      // calling the captured cb from a then-callback installed in the VM.
      this.scheduleMicrotaskViaPromise(ctx, cbH)
      return undefined
    })

    // requestAnimationFrame → runs in the render beat.
    vm.defineRawFn('requestAnimationFrame', (h) => {
      const cbH = h[0]
      if (!vm.isFunction(cbH)) return undefined
      const id = emitter.nextId('webapi-')
      emitter.emit({
        t: 'WEBAPI_ADD',
        id,
        kind: 'raf',
        label: 'requestAnimationFrame',
        line: vm.currentLine,
      })
      this.rafCallbacks.push({ id, cb: cbH.dup() })
      return id
    })

    // Minimal DOM: document.getElementById('demo') → an object whose
    // addEventListener('click', fn) registers a listener fired by simulate-event.
    this.installDom(ctx)
  }

  /** Build document.getElementById + addEventListener for the demo button. */
  private installDom(ctx: EngineCtx): void {
    const { vm } = ctx
    // We expose addEventListener as a global the returned element delegates to.
    vm.defineRawFn('__rl_addEventListener', (h) => {
      const type = vm.asString(h[0])
      const cbH = h[1]
      if (type !== 'click' || !vm.isFunction(cbH)) return undefined
      const id = ctx.emitter.nextId('listener-')
      this.eventListeners.push({ id, cb: cbH.dup(), label: 'click handler' })
      return undefined
    })
    // getElementById('demo') returns an object with addEventListener wired to
    // the host fn above; any other id returns null (element not found).
    const setup = `
      globalThis.document = {
        getElementById: function (selector) {
          if (selector !== 'demo') return null;
          return { addEventListener: function (type, cb) { __rl_addEventListener(type, cb); } };
        }
      };
    `
    vm.evalMain(setup)
  }

  /**
   * Schedule a genuine engine microtask that invokes `cbH`. We install a tiny
   * VM helper once that takes a callback and does Promise.resolve().then(cb),
   * so the ordering is the engine's real microtask ordering.
   */
  private microHelperReady = false
  private scheduleMicrotaskViaPromise(ctx: EngineCtx, cbH: QuickJSHandle): void {
    const { vm } = ctx
    if (!this.microHelperReady) {
      vm.evalMain(
        `globalThis.__rl_queueMicrotask = function (cb) { Promise.resolve().then(function () { cb(); }); };`,
      )
      this.microHelperReady = true
    }
    // Call __rl_queueMicrotask(cb) so the engine enqueues a real job.
    const ctxRaw = vm.ctx
    const helper = ctxRaw.getProp(ctxRaw.global, '__rl_queueMicrotask')
    const r = ctxRaw.callFunction(helper, ctxRaw.undefined, cbH)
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

  private runTimerCallback(
    ctx: EngineCtx,
    cb: QuickJSHandle,
    depth: number,
    kind: 'timeout' | 'interval',
  ): void {
    this.currentDepth = depth
    const err = ctx.vm.callCallback(cb)
    this.currentDepth = 0
    if (kind === 'timeout') cb.dispose()
    if (err.error) {
      ctx.emitter.emit({ t: 'RUNTIME_ERROR', message: err.error, line: err.errorLine })
      ctx.aborted = true
    }
    if (ctx.vm.interrupted) floodStop(ctx)
  }

  runLoop(ctx: EngineCtx): void {
    const { emitter } = ctx

    // 1. Top-level script already evaluated by the driver; microtask checkpoint.
    emitter.emit({
      t: 'LOOP_TICK',
      phase: 'drain-micro',
      why: 'script finished → microtask checkpoint (drain Promise jobs)',
    })
    drainMicrotasks(ctx)
    this.renderStep(ctx)

    // 2. Macrotask loop.
    while (!ctx.aborted) {
      if (ctx.budget.remaining <= 0) {
        stop(ctx, 'task')
        break
      }
      // Promote any due timers into tasks (advancing virtual time if needed).
      if (this.taskQueue.length === 0) {
        const advanced = this.promoteDueTimer(ctx)
        if (!advanced) {
          // Nothing scheduled — fire a pending user event (e.g. a button click)
          // if one was requested, otherwise the loop is idle.
          if (!this.fireNextPendingEvent(ctx)) {
            emitter.emit({
              t: 'LOOP_TICK',
              phase: 'idle',
              why: 'task queue empty and no timers pending → event loop idle',
            })
            break
          }
        }
      }
      const task = this.taskQueue.shift()!
      emitter.emit({
        t: 'LOOP_TICK',
        phase: 'run-task',
        why: `stack empty → run next macrotask (${task.label})`,
      })
      emitter.emit({ t: 'TASK_DEQUEUE', id: task.id })
      this.runTask(ctx, task)
      // Microtask checkpoint after every task (browser rule).
      emitter.emit({
        t: 'LOOP_TICK',
        phase: 'drain-micro',
        why: 'task done → microtask checkpoint',
      })
      drainMicrotasks(ctx)
      this.renderStep(ctx)
    }

    this.disposeRetained()
  }

  /**
   * Dispatch one requested simulated event (a demo-button click) as a task.
   * Returns false if no pending events / matching listeners remain.
   */
  private fireNextPendingEvent(ctx: EngineCtx): boolean {
    const { emitter } = ctx
    while (this.pendingEvents.length > 0) {
      const listenerId = this.pendingEvents.shift()!
      const listener =
        this.eventListeners.find((l) => l.id === listenerId) ??
        this.eventListeners[0]
      if (!listener) continue
      const webApiId = emitter.nextId('webapi-')
      emitter.emit({ t: 'WEBAPI_ADD', id: webApiId, kind: 'event', label: 'click', line: 1 })
      const taskId = emitter.nextId('task-')
      emitter.emit({ t: 'TASK_ENQUEUE', id: taskId, label: 'click handler', fromWebApi: webApiId })
      emitter.emit({ t: 'WEBAPI_DONE', id: webApiId })
      this.taskQueue.push({
        id: taskId,
        label: 'click handler',
        cb: listener.cb.dup(),
        fromWebApi: webApiId,
      })
      return true
    }
    return false
  }

  /** Find the next due timer (advancing the clock), run its callback path. */
  private promoteDueTimer(ctx: EngineCtx): boolean {
    const { clock, emitter } = ctx
    if (clock.size === 0) return false
    emitter.emit({
      t: 'LOOP_TICK',
      phase: 'check-stack',
      why: 'no runnable task → advance virtual time to next timer deadline',
    })
    if (!clock.advanceToNext()) return false
    const due = clock.dueNow()
    if (due.length === 0) return false
    // Fire the earliest single due timer as a task (one per loop turn).
    const timer = due[0]
    emitter.emit({ t: 'WEBAPI_DONE', id: timer.id })
    const taskId = emitter.nextId('task-')
    emitter.emit({
      t: 'TASK_ENQUEUE',
      id: taskId,
      label: timer.kind === 'timeout' ? 'timer callback' : 'interval callback',
      fromWebApi: timer.id,
    })
    this.taskQueue.push({
      id: taskId,
      label: timer.kind === 'timeout' ? 'timer callback' : 'interval callback',
      fromWebApi: timer.id,
      run: () => {
        timer.run()
        if (timer.intervalMs != null && !ctx.aborted) {
          // Re-arm interval on the virtual clock for the next period.
          clock.rearm(timer)
        } else {
          clock.clear(timer.id)
        }
      },
    })
    return true
  }

  private runTask(ctx: EngineCtx, task: QueuedTask): void {
    if (ctx.budget.remaining-- <= 0) {
      stop(ctx, 'task')
      return
    }
    if (task.run) {
      task.run()
    } else if (task.cb) {
      const err = ctx.vm.callCallback(task.cb, task.args)
      task.cb.dispose()
      if (err.error) {
        ctx.emitter.emit({ t: 'RUNTIME_ERROR', message: err.error, line: err.errorLine })
        ctx.aborted = true
      }
    }
  }

  /** Render beat: run all rAF callbacks registered so far, emit RENDER_STEP. */
  private renderStep(ctx: EngineCtx): void {
    if (ctx.aborted) return
    const { emitter } = ctx
    emitter.emit({ t: 'RENDER_STEP' })
    if (this.rafCallbacks.length === 0) return
    const batch = this.rafCallbacks
    this.rafCallbacks = []
    for (const { id, cb } of batch) {
      emitter.emit({ t: 'WEBAPI_DONE', id })
      const err = ctx.vm.callCallback(cb)
      cb.dispose()
      if (err.error) {
        emitter.emit({ t: 'RUNTIME_ERROR', message: err.error, line: err.errorLine })
        ctx.aborted = true
        break
      }
    }
    // rAF callbacks may have queued microtasks; flush them.
    drainMicrotasks(ctx)
  }

  private disposeRetained(): void {
    for (const { cb } of this.eventListeners) cb.dispose()
    this.eventListeners = []
    for (const { cb } of this.rafCallbacks) cb.dispose()
    this.rafCallbacks = []
  }
}
