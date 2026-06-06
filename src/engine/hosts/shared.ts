/**
 * Shared host helpers — microtask draining + enqueue derivation (SPEC §8).
 *
 * QuickJS exposes no enqueue hook, so we DERIVE MICROTASK_ENQUEUE by watching
 * hasPendingJob() deltas. When user code (sync eval, a timer callback, or a
 * previous microtask) leaves new pending Promise jobs behind, we emit one
 * MICROTASK_ENQUEUE per net-new job before draining. Each drained job emits
 * MICROTASK_DEQUEUE. ids are stable across the enqueue/dequeue pair (FIFO).
 */

import type { EngineCtx } from './types'

/**
 * After running some VM code that may have scheduled Promise jobs, emit
 * MICROTASK_ENQUEUE markers for any jobs now pending that we haven't announced.
 *
 * We can't know the exact count of pending jobs from QuickJS, so we model the
 * microtask queue as "at least one pending" and announce a single logical
 * enqueue per observed transition from no-pending → pending that we haven't
 * already drained. To keep ids stable and the count faithful, we announce
 * lazily inside the drain loop instead (see drainMicrotasks).
 */

/**
 * Drain the QuickJS microtask (Promise-job) queue ONE JOB AT A TIME, emitting a
 * MICROTASK_ENQUEUE immediately before each job is run (derived) and a
 * MICROTASK_DEQUEUE as it runs. Returns true if at least one job ran.
 *
 * `label` describes the drain context for the enqueue captions.
 */
export function drainMicrotasks(ctx: EngineCtx, label = 'promise job'): boolean {
  const { vm, emitter } = ctx
  let ranAny = false
  while (vm.hasPendingJob() && !ctx.aborted) {
    if (ctx.budget.remaining-- <= 0) {
      stop(ctx, 'microtask')
      return ranAny
    }
    // Derive the enqueue: there is a pending job we're about to run.
    const id = emitter.nextId('micro-')
    emitter.emit({ t: 'MICROTASK_ENQUEUE', id, label })
    emitter.emit({ t: 'MICROTASK_DEQUEUE', id })
    const step = vm.stepMicrotask()
    ranAny = ranAny || step.ran
    if (step.error) {
      emitter.emit({
        t: 'RUNTIME_ERROR',
        message: step.error,
        line: step.errorLine,
      })
      ctx.aborted = true
      return ranAny
    }
    if (vm.interrupted) {
      floodStop(ctx)
      return ranAny
    }
  }
  return ranAny
}

/** Emit the step-budget RUNTIME_ERROR (microtask-flood / runaway-loop cap). */
export function stop(ctx: EngineCtx, what: string): void {
  if (ctx.aborted) return
  ctx.aborted = true
  ctx.emitter.emit({
    t: 'RUNTIME_ERROR',
    message: `Step budget exceeded while running ${what}s — possible infinite loop or microtask flood. Execution halted (SPEC §9 safety cap).`,
  })
}

export function floodStop(ctx: EngineCtx): void {
  if (ctx.aborted) return
  ctx.aborted = true
  ctx.emitter.emit({
    t: 'RUNTIME_ERROR',
    message:
      'Execution interrupted — the program ran too long (CPU budget exceeded). Possible infinite loop.',
  })
}
