/**
 * Mock RuntimeEvent streams for UI development (SPEC.md §8, Phase 0).
 *
 * These are NOT ground-truth fixtures (those are generated from real
 * Chromium + real Node in CI during Phase 2). They are hand-authored,
 * semantically-correct event sequences so the visualization, controls and
 * playback can be built before the real engine exists. The console *order*
 * in each mock matches the documented real behavior of the scenario.
 *
 * Consumers: src/viz/**, src/editor/**, src/controls/** (Phase 1 agents
 * B & C build exclusively against these), plus the Zustand reducer tests.
 */

import type { RuntimeEvent } from './runtime-events'

/** SPEC.md §6 — verdict tags driving the UI badge. */
export type Verdict = 'SAME' | 'DIFFERS' | 'VERSION' | 'NODE-ONLY' | 'BROWSER-ONLY'

export interface MockScenario {
  id: string
  title: string
  verdict: Verdict
  host: 'browser' | 'node'
  nodeVersion?: '10' | '18'
  /** The exact source shown in the editor; event `line`s index into this. */
  code: string
  events: RuntimeEvent[]
}

/** Distributive Omit — `Omit` alone collapses a discriminated union. */
type WithoutSeq<E> = E extends { seq: number } ? Omit<E, 'seq'> : never
type EventInput = WithoutSeq<RuntimeEvent>

/** Assign monotonic `seq` (1-based) to an authored stream. */
function stream(events: EventInput[]): RuntimeEvent[] {
  return events.map((e, i) => ({ ...e, seq: i + 1 }) as RuntimeEvent)
}

// ─────────────────────────────────────────────────────────────────────────────
// S1 — microtask beats macrotask (SAME in browser and Node)
// Output: A D C B
// ─────────────────────────────────────────────────────────────────────────────

const S1_CODE = `console.log('A');
setTimeout(() => console.log('B'), 0);
Promise.resolve().then(() => console.log('C'));
console.log('D');`

/** Shared body of S1 — identical Layer-1 behavior in both hosts. */
function s1Events(host: 'browser' | 'node'): RuntimeEvent[] {
  return stream([
    { t: 'EVAL_START' },
    { t: 'LOOP_TICK', phase: 'run-task', why: 'script evaluation is the first (macro)task' },
    { t: 'STACK_PUSH', id: 'f-main', name: '(script)', line: 1 },
    { t: 'CONSOLE', level: 'log', args: ['A'], line: 1 },
    { t: 'WEBAPI_ADD', id: 'w-t1', kind: 'timeout', label: 'setTimeout · 0ms', line: 2, delayMs: 0 },
    { t: 'MICROTASK_ENQUEUE', id: 'm-p1', label: '.then(() => log C)' },
    { t: 'CONSOLE', level: 'log', args: ['D'], line: 4 },
    { t: 'STACK_POP', id: 'f-main' },
    { t: 'WEBAPI_DONE', id: 'w-t1' },
    { t: 'TASK_ENQUEUE', id: 'task-t1', label: 'setTimeout callback', fromWebApi: 'w-t1' },
    { t: 'LOOP_TICK', phase: 'check-stack', why: 'stack empty → time to drain microtasks' },
    { t: 'LOOP_TICK', phase: 'drain-micro', why: 'microtasks ALWAYS run before the next task' },
    { t: 'MICROTASK_DEQUEUE', id: 'm-p1' },
    { t: 'STACK_PUSH', id: 'f-then1', name: '() => log C', line: 3 },
    { t: 'CONSOLE', level: 'log', args: ['C'], line: 3 },
    { t: 'STACK_POP', id: 'f-then1' },
    ...(host === 'node'
      ? [{ t: 'PHASE_ENTER', phase: 'timers' } satisfies EventInput]
      : []),
    { t: 'LOOP_TICK', phase: 'run-task', why: 'microtask queue empty → running oldest task' },
    { t: 'TASK_DEQUEUE', id: 'task-t1' },
    { t: 'STACK_PUSH', id: 'f-cb1', name: '() => log B', line: 2 },
    { t: 'CONSOLE', level: 'log', args: ['B'], line: 2 },
    { t: 'STACK_POP', id: 'f-cb1' },
    { t: 'LOOP_TICK', phase: 'drain-micro', why: 'task finished → microtask checkpoint (queue empty)' },
    ...(host === 'browser' ? [{ t: 'RENDER_STEP' } satisfies EventInput] : []),
    { t: 'LOOP_TICK', phase: 'idle', why: 'all queues empty → done' },
    { t: 'EVAL_DONE' },
  ])
}

// ─────────────────────────────────────────────────────────────────────────────
// S2 — microtask queued inside the first of two timers (DIFFERS by Node version)
// Browser & Node ≥11: t1 p t2 · Node <11: t1 t2 p
// ─────────────────────────────────────────────────────────────────────────────

const S2_CODE = `setTimeout(() => {
  console.log('t1');
  Promise.resolve().then(() => console.log('p'));
}, 0);
setTimeout(() => console.log('t2'), 0);`

/** Common prefix: sync script registers two timers; both complete. */
const S2_PREFIX: EventInput[] = [
  { t: 'EVAL_START' },
  { t: 'LOOP_TICK', phase: 'run-task', why: 'script evaluation is the first (macro)task' },
  { t: 'STACK_PUSH', id: 'f-main', name: '(script)', line: 1 },
  { t: 'WEBAPI_ADD', id: 'w-t1', kind: 'timeout', label: 'setTimeout #1 · 0ms', line: 1, delayMs: 0 },
  { t: 'WEBAPI_ADD', id: 'w-t2', kind: 'timeout', label: 'setTimeout #2 · 0ms', line: 5, delayMs: 0 },
  { t: 'STACK_POP', id: 'f-main' },
  { t: 'WEBAPI_DONE', id: 'w-t1' },
  { t: 'TASK_ENQUEUE', id: 'task-t1', label: 'setTimeout #1 callback', fromWebApi: 'w-t1' },
  { t: 'WEBAPI_DONE', id: 'w-t2' },
  { t: 'TASK_ENQUEUE', id: 'task-t2', label: 'setTimeout #2 callback', fromWebApi: 'w-t2' },
  { t: 'LOOP_TICK', phase: 'drain-micro', why: 'stack empty → microtask checkpoint (queue empty)' },
]

/** First timer runs and queues a microtask. */
const S2_RUN_T1: EventInput[] = [
  { t: 'TASK_DEQUEUE', id: 'task-t1' },
  { t: 'STACK_PUSH', id: 'f-cb1', name: 'setTimeout #1 callback', line: 1 },
  { t: 'CONSOLE', level: 'log', args: ['t1'], line: 2 },
  { t: 'MICROTASK_ENQUEUE', id: 'm-p1', label: '.then(() => log p)' },
  { t: 'STACK_POP', id: 'f-cb1' },
]

const S2_MICRO_P: EventInput[] = [
  { t: 'MICROTASK_DEQUEUE', id: 'm-p1' },
  { t: 'STACK_PUSH', id: 'f-then1', name: '() => log p', line: 3 },
  { t: 'CONSOLE', level: 'log', args: ['p'], line: 3 },
  { t: 'STACK_POP', id: 'f-then1' },
]

const S2_RUN_T2: EventInput[] = [
  { t: 'TASK_DEQUEUE', id: 'task-t2' },
  { t: 'STACK_PUSH', id: 'f-cb2', name: 'setTimeout #2 callback', line: 5 },
  { t: 'CONSOLE', level: 'log', args: ['t2'], line: 5 },
  { t: 'STACK_POP', id: 'f-cb2' },
]

/** Browser: per-task microtask checkpoint → t1 p t2. */
const s2BrowserEvents = stream([
  ...S2_PREFIX,
  { t: 'LOOP_TICK', phase: 'run-task', why: 'running oldest task: setTimeout #1' },
  ...S2_RUN_T1,
  { t: 'LOOP_TICK', phase: 'drain-micro', why: 'task finished → microtask checkpoint runs BEFORE the next task' },
  ...S2_MICRO_P,
  { t: 'LOOP_TICK', phase: 'run-task', why: 'microtasks drained → running next task: setTimeout #2' },
  ...S2_RUN_T2,
  { t: 'LOOP_TICK', phase: 'drain-micro', why: 'task finished → microtask checkpoint (queue empty)' },
  { t: 'RENDER_STEP' },
  { t: 'LOOP_TICK', phase: 'idle', why: 'all queues empty → done' },
  { t: 'EVAL_DONE' },
])

/** Node ≥11: drainMode 'per-callback' — same observable order as browser. */
const s2Node18Events = stream([
  ...S2_PREFIX,
  { t: 'PHASE_ENTER', phase: 'timers' },
  { t: 'LOOP_TICK', phase: 'run-task', why: 'timers phase: running expired timer #1' },
  ...S2_RUN_T1,
  { t: 'LOOP_TICK', phase: 'drain-micro', why: 'Node ≥11 drains microtasks after EACH timer callback' },
  ...S2_MICRO_P,
  { t: 'LOOP_TICK', phase: 'run-task', why: 'timers phase: running expired timer #2' },
  ...S2_RUN_T2,
  { t: 'LOOP_TICK', phase: 'drain-micro', why: 'microtask checkpoint (queue empty)' },
  { t: 'PHASE_ENTER', phase: 'pending' },
  { t: 'PHASE_ENTER', phase: 'poll' },
  { t: 'PHASE_ENTER', phase: 'check' },
  { t: 'PHASE_ENTER', phase: 'close' },
  { t: 'LOOP_TICK', phase: 'idle', why: 'all queues empty → done' },
  { t: 'EVAL_DONE' },
])

/** Node <11: drainMode 'per-phase' — microtask waits until the timers phase ends. */
const s2Node10Events = stream([
  ...S2_PREFIX,
  { t: 'PHASE_ENTER', phase: 'timers' },
  { t: 'LOOP_TICK', phase: 'run-task', why: 'timers phase: running expired timer #1' },
  ...S2_RUN_T1,
  { t: 'LOOP_TICK', phase: 'run-task', why: 'Node <11 finishes the WHOLE timers phase before microtasks' },
  ...S2_RUN_T2,
  { t: 'LOOP_TICK', phase: 'drain-micro', why: 'timers phase done → NOW microtasks drain (the v11 change)' },
  ...S2_MICRO_P,
  { t: 'PHASE_ENTER', phase: 'pending' },
  { t: 'PHASE_ENTER', phase: 'poll' },
  { t: 'PHASE_ENTER', phase: 'check' },
  { t: 'PHASE_ENTER', phase: 'close' },
  { t: 'LOOP_TICK', phase: 'idle', why: 'all queues empty → done' },
  { t: 'EVAL_DONE' },
])

// ─────────────────────────────────────────────────────────────────────────────
// Button demo — the classic click listener (BROWSER-ONLY)
// Includes one simulated click so playback shows the full loop.
// ─────────────────────────────────────────────────────────────────────────────

const BUTTON_CODE = `const btn = document.getElementById('demo');
btn.addEventListener('click', function onClick() {
  console.log('clicked!');
});
console.log('listener attached');`

const buttonEvents = stream([
  { t: 'EVAL_START' },
  { t: 'LOOP_TICK', phase: 'run-task', why: 'script evaluation is the first (macro)task' },
  { t: 'STACK_PUSH', id: 'f-main', name: '(script)', line: 1 },
  { t: 'WEBAPI_ADD', id: 'w-ev1', kind: 'event', label: "click → onClick", line: 2 },
  { t: 'CONSOLE', level: 'log', args: ['listener attached'], line: 5 },
  { t: 'STACK_POP', id: 'f-main' },
  { t: 'LOOP_TICK', phase: 'drain-micro', why: 'stack empty → microtask checkpoint (queue empty)' },
  { t: 'RENDER_STEP' },
  { t: 'LOOP_TICK', phase: 'idle', why: 'queues empty — waiting for events (click the button!)' },
  // — user clicks —
  { t: 'TASK_ENQUEUE', id: 'task-click1', label: 'onClick (click event)', fromWebApi: 'w-ev1' },
  { t: 'LOOP_TICK', phase: 'run-task', why: 'event task arrived → running onClick' },
  { t: 'TASK_DEQUEUE', id: 'task-click1' },
  { t: 'STACK_PUSH', id: 'f-onclick1', name: 'onClick', line: 2 },
  { t: 'CONSOLE', level: 'log', args: ['clicked!'], line: 3 },
  { t: 'STACK_POP', id: 'f-onclick1' },
  { t: 'LOOP_TICK', phase: 'drain-micro', why: 'task finished → microtask checkpoint (queue empty)' },
  { t: 'RENDER_STEP' },
  { t: 'LOOP_TICK', phase: 'idle', why: 'listener still attached — waiting for more clicks' },
  { t: 'EVAL_DONE' },
])

// ─────────────────────────────────────────────────────────────────────────────

export const MOCK_SCENARIOS: MockScenario[] = [
  { id: 's1-browser', title: 'S1 · Microtask beats macrotask (Browser)', verdict: 'SAME', host: 'browser', code: S1_CODE, events: s1Events('browser') },
  { id: 's1-node', title: 'S1 · Microtask beats macrotask (Node 18)', verdict: 'SAME', host: 'node', nodeVersion: '18', code: S1_CODE, events: s1Events('node') },
  { id: 's2-browser', title: 'S2 · Microtask inside first of two timers (Browser)', verdict: 'VERSION', host: 'browser', code: S2_CODE, events: s2BrowserEvents },
  { id: 's2-node18', title: 'S2 · Microtask inside first of two timers (Node ≥11)', verdict: 'VERSION', host: 'node', nodeVersion: '18', code: S2_CODE, events: s2Node18Events },
  { id: 's2-node10', title: 'S2 · Microtask inside first of two timers (Node 10)', verdict: 'VERSION', host: 'node', nodeVersion: '10', code: S2_CODE, events: s2Node10Events },
  { id: 'button-demo', title: 'Button · The classic click listener (Browser)', verdict: 'BROWSER-ONLY', host: 'browser', code: BUTTON_CODE, events: buttonEvents },
]

export function getMockScenario(id: string): MockScenario {
  const found = MOCK_SCENARIOS.find((s) => s.id === id)
  if (!found) throw new Error(`Unknown mock scenario: ${id}`)
  return found
}
