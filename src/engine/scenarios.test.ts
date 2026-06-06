/**
 * S1–S6 scenario catalog (SPEC.md §6) — the engine's regression suite.
 *
 * Phase 0: these are FAILING specs (TDD red) — `runProgram` is a stub.
 * Phase 1, Agent A: make them green with the real QuickJS-WASM engine.
 * Phase 2: console-order expectations here are cross-checked against
 * ground-truth fixtures captured from real Chromium + real Node in CI.
 * The Node-<11 expectations are historical, not CI-verified (Node 10 is
 * EOL) — sourced from documented behavior of the pre-v11 microtask drain.
 */

import { describe, expect, it } from 'vitest'
import type { RuntimeEvent } from '@/contract/runtime-events'
import { runProgram } from './index'

const logs = (events: RuntimeEvent[]) =>
  events.filter((e) => e.t === 'CONSOLE').map((e) => e.args.join(' '))

const runtimeError = (events: RuntimeEvent[]) =>
  events.find((e) => e.t === 'RUNTIME_ERROR')

// ─── S1 · SAME — microtask beats macrotask ──────────────────────────────────

const S1 = `console.log('A');
setTimeout(() => console.log('B'), 0);
Promise.resolve().then(() => console.log('C'));
console.log('D');`

describe('S1 — microtask beats macrotask (SAME)', () => {
  it('browser: A D C B', async () => {
    expect(logs(await runProgram(S1, { host: 'browser' }))).toEqual(['A', 'D', 'C', 'B'])
  })

  it('node 18: A D C B — Layer-1 ordering is universal', async () => {
    expect(logs(await runProgram(S1, { host: 'node', nodeVersion: '18' }))).toEqual(['A', 'D', 'C', 'B'])
  })
})

// ─── S2 · VERSION — microtask queued inside the first of two timers ────────

const S2 = `setTimeout(() => {
  console.log('t1');
  Promise.resolve().then(() => console.log('p'));
}, 0);
setTimeout(() => console.log('t2'), 0);`

describe('S2 — microtask inside first of two timers (VERSION)', () => {
  it('browser: t1 p t2', async () => {
    expect(logs(await runProgram(S2, { host: 'browser' }))).toEqual(['t1', 'p', 't2'])
  })

  it('node ≥11 (per-callback drain): t1 p t2', async () => {
    expect(logs(await runProgram(S2, { host: 'node', nodeVersion: '18' }))).toEqual(['t1', 'p', 't2'])
  })

  // Historical, not CI-verified: documented pre-v11 per-phase microtask drain.
  it('node <11 (per-phase drain): t1 t2 p', async () => {
    expect(logs(await runProgram(S2, { host: 'node', nodeVersion: '10' }))).toEqual(['t1', 't2', 'p'])
  })
})

// ─── S3 · NODE-ONLY — priority ladder ───────────────────────────────────────

const S3 = `setImmediate(() => console.log('immediate'));
Promise.resolve().then(() => console.log('promise'));
process.nextTick(() => console.log('nextTick'));
console.log('sync');`

describe('S3 — nextTick > promise > setImmediate (NODE-ONLY)', () => {
  it('node: sync nextTick promise immediate', async () => {
    const events = await runProgram(S3, { host: 'node', nodeVersion: '18' })
    expect(logs(events)).toEqual(['sync', 'nextTick', 'promise', 'immediate'])
    // nextTick drains via its own queue, not the microtask queue
    expect(events.some((e) => e.t === 'NEXTTICK_ENQUEUE')).toBe(true)
  })

  it('browser: real ReferenceError for setImmediate, nothing logs', async () => {
    const events = await runProgram(S3, { host: 'browser' })
    const err = runtimeError(events)
    expect(err?.message).toMatch(/setImmediate/)
    expect(logs(events)).toEqual([])
  })
})

// ─── S4 · NODE-ONLY — setTimeout(0) vs setImmediate ────────────────────────

const S4 = `setTimeout(() => console.log('timeout'), 0);
setImmediate(() => console.log('immediate'));`

describe('S4 — setTimeout(0) vs setImmediate (NODE-ONLY, non-deterministic)', () => {
  it('node: both run, top-level order is the documented toss-up', async () => {
    const events = await runProgram(S4, { host: 'node', nodeVersion: '18' })
    expect(logs(events).sort()).toEqual(['immediate', 'timeout'])
    // the phase ring explains the ambiguity: timers phase vs check phase
    const phases = events.filter((e) => e.t === 'PHASE_ENTER').map((e) => e.phase)
    expect(phases).toContain('timers')
    expect(phases).toContain('check')
  })

  // Deterministic half of S4: inside an I/O (poll-phase) callback,
  // setImmediate ALWAYS beats setTimeout(0). The simulated fs.readFile host fn
  // (Agent A, user-approved) completes in the poll phase; setImmediate's check
  // phase runs in the same loop iteration (right after poll), while setTimeout
  // waits for the timers phase of the NEXT iteration → immediate first.
  it('node: inside an I/O callback, setImmediate deterministically first', async () => {
    const code = `fs.readFile('/etc/data', (err, data) => {
  setTimeout(() => console.log('timeout'), 0);
  setImmediate(() => console.log('immediate'));
});`
    const events = await runProgram(code, { host: 'node', nodeVersion: '18' })
    expect(logs(events)).toEqual(['immediate', 'timeout'])
    // the I/O callback ran in the poll phase; check phase (setImmediate) follows
    const phases = events.filter((e) => e.t === 'PHASE_ENTER').map((e) => e.phase)
    expect(phases).toContain('poll')
    expect(phases).toContain('check')
  })

  it('browser: real ReferenceError for setImmediate', async () => {
    const events = await runProgram(S4, { host: 'browser' })
    expect(runtimeError(events)?.message).toMatch(/setImmediate/)
  })
})

// ─── S5 · BROWSER-ONLY — requestAnimationFrame & the render step ───────────

const S5 = `console.log('sync');
requestAnimationFrame(() => console.log('raf'));
Promise.resolve().then(() => console.log('micro'));
setTimeout(() => console.log('task'), 0);`

describe('S5 — requestAnimationFrame & the render step (BROWSER-ONLY)', () => {
  it('browser: rAF runs in the render beat, after the microtask checkpoint', async () => {
    const events = await runProgram(S5, { host: 'browser' })
    const out = logs(events)
    expect(out.slice(0, 2)).toEqual(['sync', 'micro'])
    expect(out.sort()).toEqual(['micro', 'raf', 'sync', 'task'])
    // the raf log must come after a RENDER_STEP in the stream
    const renderSeq = events.find((e) => e.t === 'RENDER_STEP')?.seq ?? Infinity
    const rafLog = events.find((e) => e.t === 'CONSOLE' && e.args[0] === 'raf')
    expect(rafLog && rafLog.seq > renderSeq).toBe(true)
  })

  it('node: real ReferenceError for requestAnimationFrame; sync ran first', async () => {
    const events = await runProgram(S5, { host: 'node', nodeVersion: '18' })
    expect(logs(events)).toEqual(['sync'])
    expect(runtimeError(events)?.message).toMatch(/requestAnimationFrame/)
  })
})

// ─── S6 · BROWSER-ONLY behavior — nested-timer clamping ─────────────────────

const S6 = `let depth = 0;
function nest() {
  depth += 1;
  console.log('depth ' + depth);
  if (depth < 7) setTimeout(nest, 0);
}
setTimeout(nest, 0);`

describe('S6 — nested setTimeout(0) clamping (BROWSER-ONLY behavior)', () => {
  it('browser: effective delay floors to ≥4ms at nesting depth ≥5', async () => {
    const events = await runProgram(S6, { host: 'browser' })
    expect(logs(events)).toEqual([1, 2, 3, 4, 5, 6, 7].map((d) => `depth ${d}`))
    const delays = events
      .filter((e) => e.t === 'WEBAPI_ADD' && e.kind === 'timeout')
      .map((e) => (e as Extract<RuntimeEvent, { t: 'WEBAPI_ADD' }>).delayMs)
    expect(delays).toHaveLength(7)
    expect(delays.slice(0, 4).every((d) => (d ?? 0) < 4)).toBe(true) // depth 1–4: unclamped
    expect(delays.slice(4).every((d) => (d ?? 0) >= 4)).toBe(true) // depth ≥5: ≥4ms floor
  })

  it('node: no 4ms clamp — all nested timers stay <4ms', async () => {
    const events = await runProgram(S6, { host: 'node', nodeVersion: '18' })
    expect(logs(events)).toEqual([1, 2, 3, 4, 5, 6, 7].map((d) => `depth ${d}`))
    const delays = events
      .filter((e) => e.t === 'WEBAPI_ADD' && e.kind === 'timeout')
      .map((e) => (e as Extract<RuntimeEvent, { t: 'WEBAPI_ADD' }>).delayMs)
    expect(delays.every((d) => (d ?? 0) < 4)).toBe(true)
  })
})
