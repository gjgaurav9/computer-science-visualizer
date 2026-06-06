/**
 * Engine public entry — Phase 1, Agent A (src/engine/** ownership).
 *
 * The worker-free core: runs a program under a host scheduler and resolves with
 * the complete RuntimeEvent stream. The Web Worker wrapper (worker.ts) builds on
 * top of it; tests and the side-by-side diff call this directly.
 */

export { runProgram, type RunOptions } from './driver'
export { type ModuleLoader, defaultModuleLoader } from './vm'
