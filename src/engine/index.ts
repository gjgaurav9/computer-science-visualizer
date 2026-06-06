/**
 * Engine public entry — Phase 1, Agent A (src/engine/** ownership).
 *
 * Phase 0 defines only this signature so the S1–S6 scenario specs compile
 * (and FAIL — TDD red). The implementation (QuickJS-WASM VM + host functions
 * + driver loop + BrowserHost/NodeHost) replaces the body in Phase 1.
 *
 * This function is the worker-free core: it runs a program under a host
 * scheduler and resolves with the complete RuntimeEvent stream. The Web
 * Worker wrapper (ControlMsg/WorkerMsg, stepping, pause/resume) builds on
 * top of it; tests and the side-by-side diff call it directly.
 */

import type { RuntimeEvent } from '@/contract/runtime-events'

export interface RunOptions {
  host: 'browser' | 'node'
  /** Node microtask drain mode: '10' → per-phase, '18' → per-callback. */
  nodeVersion?: '10' | '18'
}

export async function runProgram(_code: string, _opts: RunOptions): Promise<RuntimeEvent[]> {
  throw new Error('engine not implemented — Phase 1 (SPEC.md §8, Agent A)')
}
