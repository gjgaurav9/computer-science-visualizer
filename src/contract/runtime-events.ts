/**
 * ═══════════════════════════════════════════════════════════════════════════
 * FROZEN CONTRACT — do not modify without explicit user approval (SPEC.md §5).
 *
 * Single source of truth for everything that crosses the worker ↔ UI boundary.
 * The engine worker PRODUCES `RuntimeEvent`s; the UI CONSUMES them. The UI
 * sends `ControlMsg`s; the worker replies with `WorkerMsg`s. Nothing else
 * crosses this boundary.
 *
 * Every event has a monotonic `seq` and (where meaningful) a source `line`
 * for editor highlighting. `LOOP_TICK.why` carries the one-line human
 * explanation the UI shows ("stack empty → draining microtasks").
 * ═══════════════════════════════════════════════════════════════════════════
 */

export type RuntimeEvent =
  | { t: 'STACK_PUSH'; seq: number; id: string; name: string; line: number }
  | { t: 'STACK_POP'; seq: number; id: string }
  | { t: 'WEBAPI_ADD'; seq: number; id: string; kind: 'timeout' | 'interval' | 'event' | 'fetch' | 'raf'; label: string; line: number; delayMs?: number }
  | { t: 'WEBAPI_DONE'; seq: number; id: string }
  | { t: 'TASK_ENQUEUE'; seq: number; id: string; label: string; fromWebApi?: string }
  | { t: 'TASK_DEQUEUE'; seq: number; id: string }
  | { t: 'MICROTASK_ENQUEUE'; seq: number; id: string; label: string }
  | { t: 'MICROTASK_DEQUEUE'; seq: number; id: string }
  | { t: 'NEXTTICK_ENQUEUE'; seq: number; id: string; label: string }      // Node
  | { t: 'NEXTTICK_DEQUEUE'; seq: number; id: string }                     // Node
  | { t: 'PHASE_ENTER'; seq: number; phase: 'timers' | 'pending' | 'poll' | 'check' | 'close' } // Node
  | { t: 'RENDER_STEP'; seq: number }                                      // Browser
  | { t: 'LOOP_TICK'; seq: number; phase: 'check-stack' | 'drain-micro' | 'run-task' | 'idle'; why: string }
  | { t: 'CONSOLE'; seq: number; level: 'log' | 'warn' | 'error'; args: string[]; line: number }
  | { t: 'EVAL_START'; seq: number }
  | { t: 'EVAL_DONE'; seq: number }
  | { t: 'RUNTIME_ERROR'; seq: number; api?: string; message: string; line?: number }

export type ControlMsg =
  | { type: 'run'; code: string; host: 'browser' | 'node'; nodeVersion?: '10' | '18'; mode: 'auto' | 'step'; speed: number }
  | { type: 'step' }
  | { type: 'pause' }
  | { type: 'resume' }
  | { type: 'reset' }
  | { type: 'simulate-event'; id: string }

export type WorkerMsg =
  | { type: 'events'; batch: RuntimeEvent[] }
  | { type: 'awaiting-step' }
  | { type: 'finished' }
