/**
 * Driver (SPEC §4) — Agent A. The worker-free core that ties everything
 * together: instrument → VM → install host → eval top-level → run host loop →
 * return the complete RuntimeEvent stream.
 *
 * Event-stream discipline (SPEC §8): EVAL_START first, EVAL_DONE last; the
 * top-level script is a STACK_PUSH '(script)' frame.
 */

import { Emitter } from './emitter'
import { VirtualClock } from './clock'
import { VM, type ModuleLoader, type VMHooks } from './vm'
import { instrument, InstrumentError } from './instrument'
import { BrowserHost } from './hosts/browser'
import { NodeHost } from './hosts/node'
import type { EngineCtx, Host } from './hosts/types'
import type { RuntimeEvent } from '@/contract/runtime-events'

export interface RunOptions {
  host: 'browser' | 'node'
  /** Node microtask drain mode: '10' → per-phase, '18' → per-callback. */
  nodeVersion?: '10' | '18'
  /** Override the WASM variant loader (Phase 2 wires the browser/worker path). */
  moduleLoader?: ModuleLoader
  /** Safety: max events emitted before the run is capped. */
  maxEvents?: number
  /** Safety: max callback executions before the run is halted. */
  stepBudget?: number
  /**
   * Browser only: listener ids (from a prior run's registered demo-button
   * listeners) to fire as click events after the initial run settles. Used by
   * the worker to implement `simulate-event`. If a listener exists but no id is
   * matched, the first listener is used.
   */
  simulateEvents?: string[]
}

const SCRIPT_FRAME = '__script__'
const DEFAULT_STEP_BUDGET = 50_000

/** Build the host scheduler for the requested runtime/version. */
function makeHost(opts: RunOptions): Host {
  if (opts.host === 'browser') return new BrowserHost(opts.simulateEvents)
  const drainMode = opts.nodeVersion === '10' ? 'per-phase' : 'per-callback'
  return new NodeHost(drainMode)
}

/**
 * Run a program to completion and resolve with the full event stream. Pure
 * (no Worker, no DOM) so vitest and the side-by-side diff call it directly.
 */
export async function runProgram(
  code: string,
  opts: RunOptions,
): Promise<RuntimeEvent[]> {
  const emitter = new Emitter(opts.maxEvents ?? 20000)
  emitter.emit({ t: 'EVAL_START' })

  // Instrument for observability (animation only). Parse failure → friendly error.
  let instrumented: string
  try {
    instrumented = instrument(code).code
  } catch (e) {
    if (e instanceof InstrumentError) {
      emitter.emit({ t: 'RUNTIME_ERROR', message: `SyntaxError: ${e.message}`, line: e.line })
    } else {
      emitter.emit({ t: 'RUNTIME_ERROR', message: `SyntaxError: ${(e as Error).message}` })
    }
    emitter.emit({ t: 'EVAL_DONE' })
    return emitter.all()
  }

  const clock = new VirtualClock()
  const ctx: EngineCtx = {
    vm: undefined as unknown as VM,
    emitter,
    clock,
    budget: { remaining: opts.stepBudget ?? DEFAULT_STEP_BUDGET },
    aborted: false,
  }

  const hooks: VMHooks = {
    onConsole: (level, args) =>
      emitter.emit({ t: 'CONSOLE', level, args, line: ctx.vm?.currentLine ?? 1 }),
    onPush: (id, name, line) => emitter.emit({ t: 'STACK_PUSH', id, name, line }),
    onPop: (id) => emitter.emit({ t: 'STACK_POP', id }),
    onLine: () => {
      /* currentLine is tracked on the VM; no event per line (too noisy) */
    },
  }

  const vm = await VM.create(hooks, opts.moduleLoader)
  ctx.vm = vm
  const host = makeHost(opts)

  try {
    host.install(ctx)

    // Top-level script frame.
    emitter.emit({ t: 'STACK_PUSH', id: SCRIPT_FRAME, name: '(script)', line: 1 })
    const evalResult = vm.evalMain(instrumented)
    emitter.emit({ t: 'STACK_POP', id: SCRIPT_FRAME })

    if (evalResult.error) {
      emitter.emit({
        t: 'RUNTIME_ERROR',
        message: evalResult.error,
        line: evalResult.errorLine,
      })
      ctx.aborted = true
    }

    if (!ctx.aborted) {
      host.runLoop(ctx)
    }
  } finally {
    vm.dispose()
  }

  emitter.emit({ t: 'EVAL_DONE' })
  return emitter.all()
}
