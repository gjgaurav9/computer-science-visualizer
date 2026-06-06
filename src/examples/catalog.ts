/**
 * The example catalog — the gallery's content and (with src/engine's
 * scenario specs) the project's living regression suite.
 *
 * Three flavors:
 *  - 'scenario' — S1–S6 from SPEC.md §6. The runtime-comparison backbone.
 *  - 'classic'  — the canonical button/setTimeout demos everyone expects.
 *  - 'bug'      — SPEC.md §1.4: ordering rules tied to a real symptom a dev
 *                 actually hit. This is a differentiator; treat it as such.
 *
 * Every `code` snippet stays inside SPEC.md §9 v1 scope (console, timers,
 * promises, async/await, queueMicrotask, process.nextTick / setImmediate,
 * requestAnimationFrame, and addEventListener on the demo button) and is
 * kept SHORT — these get animated step by step, not just read.
 *
 * `expectedOutput` orders are VERIFIED, not guessed:
 *  - node18 / node10: where the APIs exist under Node, the order was captured
 *    by running the snippet under real Node (v22 here; v11+ drain semantics).
 *    node10 columns are HISTORICAL (pre-v11 per-phase drain, Node 10 is EOL)
 *    and are reasoned from documented behavior — flagged inline.
 *  - browser: reasoned from the WHATWG HTML spec (task → microtask checkpoint
 *    → render step) where no headless capture is wired up yet. Phase 2 pins
 *    all of these to real Chromium (Playwright) + real Node fixtures in CI.
 */

import type { Verdict } from '@/contract/mock-stream'

export interface Example {
  /** Stable, URL-safe id. Used by the gallery, deep links, and engine wiring. */
  id: string
  title: string
  /** SPEC §6 badge: SAME | DIFFERS | VERSION | NODE-ONLY | BROWSER-ONLY. */
  verdict: Verdict
  category: 'scenario' | 'bug' | 'classic'
  /** Runnable source, within SPEC §9 v1 scope ONLY. Event `line`s index into it. */
  code: string
  defaultHost: 'browser' | 'node'
  /** S2-style: this example's output flips on the Node 10 / ≥11 toggle. */
  nodeVersionSensitive?: boolean
  /** One-liner for the gallery card. */
  blurb: string
  /** Markdown: what happens and WHY. The teaching text. */
  explanation: string
  /** category 'bug': the real-world symptom a dev hits before they understand this. */
  symptom?: string
  /** Nudge for the predict-then-run panel. */
  predictHint?: string
  /**
   * Documented console order per runtime (CI-verified in Phase 2).
   * `node10` is historical (pre-v11), not CI-verified. Omit a key when the
   * snippet throws a ReferenceError in that runtime (no output).
   */
  expectedOutput?: { browser?: string[]; node18?: string[]; node10?: string[] }
}

// ─────────────────────────────────────────────────────────────────────────────
// Scenarios S1–S6 — code kept byte-identical to src/engine/scenarios.test.ts
// so the catalog and the engine suite never drift.
// ─────────────────────────────────────────────────────────────────────────────

const S1_CODE = `console.log('A');
setTimeout(() => console.log('B'), 0);
Promise.resolve().then(() => console.log('C'));
console.log('D');`

const S2_CODE = `setTimeout(() => {
  console.log('t1');
  Promise.resolve().then(() => console.log('p'));
}, 0);
setTimeout(() => console.log('t2'), 0);`

const S3_CODE = `setImmediate(() => console.log('immediate'));
Promise.resolve().then(() => console.log('promise'));
process.nextTick(() => console.log('nextTick'));
console.log('sync');`

const S4_CODE = `setTimeout(() => console.log('timeout'), 0);
setImmediate(() => console.log('immediate'));`

const S5_CODE = `console.log('sync');
requestAnimationFrame(() => console.log('raf'));
Promise.resolve().then(() => console.log('micro'));
setTimeout(() => console.log('task'), 0);`

const S6_CODE = `let depth = 0;
function nest() {
  depth += 1;
  console.log('depth ' + depth);
  if (depth < 7) setTimeout(nest, 0);
}
setTimeout(nest, 0);`

// ─────────────────────────────────────────────────────────────────────────────
// Classic demos
// ─────────────────────────────────────────────────────────────────────────────

const BUTTON_CODE = `const btn = document.getElementById('demo');
btn.addEventListener('click', function onClick() {
  console.log('clicked!');
});
console.log('listener attached');`

const STARTER_CODE = `console.log('start');
setTimeout(() => console.log('timeout'), 0);
queueMicrotask(() => console.log('microtask'));
console.log('end');`

// ─────────────────────────────────────────────────────────────────────────────
// Bug-connected examples (SPEC §1.4). Each ≤20 lines, verified under Node where
// the APIs exist (see header). Symptom → ordering rule → fix.
// ─────────────────────────────────────────────────────────────────────────────

const BUG_LATE_REJECTION_CODE = `async function load() {
  try {
    await Promise.reject(new Error('boom'));
  } catch (e) {
    console.log('caught:', e.message);
  }
}
console.log('start');
load();
console.log('end');`

const BUG_AWAIT_SPLIT_CODE = `let count = 0;
async function bump(label) {
  count += 1;
  await Promise.resolve();
  console.log(label, 'sees count =', count);
}
bump('A');
bump('B');
console.log('sync count =', count);`

const BUG_MICROTASK_FLOOD_CODE = `console.log('schedule timer');
setTimeout(() => console.log('timer fired'), 0);
function flood(n) {
  if (n === 0) return;
  Promise.resolve().then(() => flood(n - 1));
}
flood(5);
console.log('sync done');`

const BUG_BLOCKING_LOOP_CODE = `setTimeout(() => console.log('I wanted to run during the loop'), 0);
const end = Date.now() + 30;
while (Date.now() < end) {}
console.log('loop done (blocked the loop the whole time)');`

const BUG_AWAIT_CHUNK_CODE = `setTimeout(() => console.log('the loop got a turn'), 0);
async function chunk() {
  for (let i = 0; i < 4; i++) {
    await Promise.resolve();
    console.log('chunk', i);
  }
}
chunk();
console.log('sync done');`

const BUG_NEXTTICK_STARVE_CODE = `setTimeout(() => console.log('timeout (starved)'), 0);
let n = 0;
function spin() {
  if (n++ > 3) return;
  console.log('nextTick', n);
  process.nextTick(spin);
}
process.nextTick(spin);
console.log('sync done');`

// ─────────────────────────────────────────────────────────────────────────────

export const EXAMPLES: Example[] = [
  // ─── S1 ────────────────────────────────────────────────────────────────────
  {
    id: 's1-microtask-beats-macrotask',
    title: 'S1 · Microtask beats macrotask',
    verdict: 'SAME',
    category: 'scenario',
    code: S1_CODE,
    defaultHost: 'browser',
    blurb: 'A timer and a promise both queued — the promise still wins. Same everywhere.',
    predictHint: 'Two of these run later. Which order do the deferred ones print in?',
    explanation:
      'This is Layer 1 — the language — and it never varies by runtime. ' +
      '`A` and `D` log synchronously as the script runs top to bottom. The ' +
      '`setTimeout` callback becomes a **task** (macrotask); the `.then` ' +
      'callback becomes a **microtask**. The rule: when the call stack empties, ' +
      'the engine drains the *entire* microtask queue **before** it touches the ' +
      'next task. So `C` (microtask) prints before `B` (task), giving `A D C B`. ' +
      'Browser or Node, v8 or v10 or v22 — identical. Promise ordering is the ' +
      "engine's, not the host's.",
    expectedOutput: {
      browser: ['A', 'D', 'C', 'B'],
      node18: ['A', 'D', 'C', 'B'],
      node10: ['A', 'D', 'C', 'B'], // historical: Layer-1 order is version-independent
    },
  },

  // ─── S2 ────────────────────────────────────────────────────────────────────
  {
    id: 's2-microtask-in-first-timer',
    title: 'S2 · Microtask queued inside the first of two timers',
    verdict: 'VERSION',
    category: 'scenario',
    code: S2_CODE,
    defaultHost: 'node',
    nodeVersionSensitive: true,
    blurb: 'The headline demo: the same code prints differently on Node 10 vs ≥11.',
    predictHint: 'Does the promise from inside timer #1 run before or after timer #2?',
    explanation:
      'Two timers are queued; the first one, when it runs, queues a microtask ' +
      '(`p`). The question is *when* that microtask gets to run. ' +
      '**Browser & Node ≥11** run a microtask checkpoint after **each** task ' +
      "callback, so `p` slots in before timer #2: `t1 p t2`. **Node <11** " +
      'finished the *whole* timers phase before draining microtasks, so both ' +
      'timers fired first: `t1 t2 p`. This is the real **Node v11 microtask ' +
      'change** — code that relied on the old grouping silently reordered on ' +
      'upgrade. Flip the Node 10 / ≥11 toggle and watch the order move.',
    expectedOutput: {
      browser: ['t1', 'p', 't2'],
      node18: ['t1', 'p', 't2'],
      node10: ['t1', 't2', 'p'], // historical: pre-v11 per-phase microtask drain
    },
  },

  // ─── S3 ────────────────────────────────────────────────────────────────────
  {
    id: 's3-priority-ladder',
    title: 'S3 · The Node priority ladder',
    verdict: 'NODE-ONLY',
    category: 'scenario',
    code: S3_CODE,
    defaultHost: 'node',
    blurb: 'nextTick > promise > setImmediate. And the whole thing is a ReferenceError in a browser.',
    predictHint: 'Rank: sync code, a promise, process.nextTick, setImmediate.',
    explanation:
      'Node has *two* pre-task queues, not one. After the sync code (`sync`) ' +
      'finishes, Node drains the **nextTick queue** first, then the **microtask ' +
      '(promise) queue**, and only then advances the event loop to the **check** ' +
      'phase where `setImmediate` runs. Hence `sync nextTick promise immediate`. ' +
      '`process.nextTick` and `setImmediate` are Node host APIs — neither exists ' +
      'in a browser, so the browser column is a real `ReferenceError` and nothing ' +
      'logs. That is a host (Layer 2) difference, not a language one.',
    expectedOutput: {
      node18: ['sync', 'nextTick', 'promise', 'immediate'],
      node10: ['sync', 'nextTick', 'promise', 'immediate'], // historical: ladder predates v11
      // browser: ReferenceError (setImmediate undefined) — no output, omitted by design
    },
  },

  // ─── S4 ────────────────────────────────────────────────────────────────────
  {
    id: 's4-timeout-vs-setimmediate',
    title: 'S4 · setTimeout(0) vs setImmediate',
    verdict: 'NODE-ONLY',
    category: 'scenario',
    code: S4_CODE,
    defaultHost: 'node',
    blurb: 'At the top level the order is a coin toss. Inside I/O, setImmediate always wins.',
    predictHint: 'Which fires first — and are you sure it is the same every run?',
    explanation:
      'A genuinely non-deterministic one at the top level. `setTimeout(…, 0)` ' +
      'lands in the **timers** phase; `setImmediate` lands in the **check** ' +
      "phase. Which the loop reaches first depends on whether the 0ms timer's " +
      'threshold has elapsed by the time the loop starts — so the top-level ' +
      'order can be `timeout immediate` *or* `immediate timeout` between runs. ' +
      "The determinism returns **inside an I/O callback** (poll phase): from " +
      'there the next phase is always **check**, so `setImmediate` reliably ' +
      'beats `setTimeout(0)`. The phase ring animation is the whole point here. ' +
      'Both APIs are Node-only; the browser column is a `ReferenceError`.',
    expectedOutput: {
      // Top-level order is a documented toss-up — the set is fixed, the order is not.
      node18: ['immediate', 'timeout'],
      node10: ['immediate', 'timeout'], // historical: same toss-up, not a v11 change
      // browser: ReferenceError (setImmediate undefined) — omitted
    },
  },

  // ─── S5 ────────────────────────────────────────────────────────────────────
  {
    id: 's5-raf-render-step',
    title: 'S5 · requestAnimationFrame & the render step',
    verdict: 'BROWSER-ONLY',
    category: 'scenario',
    code: S5_CODE,
    defaultHost: 'browser',
    blurb: 'rAF is not a microtask and not a timer — it runs in the render beat.',
    predictHint: 'Where does requestAnimationFrame fall relative to the promise and the timer?',
    explanation:
      'The browser event loop has a beat the language spec knows nothing about: ' +
      'the **render step**. After the script runs (`sync`) the microtask ' +
      'checkpoint fires (`micro`), then — if it is time to paint — the browser ' +
      'runs queued `requestAnimationFrame` callbacks (`raf`) right before ' +
      'rendering. The `setTimeout` task (`task`) is a separate, later turn of the ' +
      'loop. So `sync` and `micro` come first and in that order; `raf` runs in ' +
      'the render beat. `requestAnimationFrame` does not exist in Node, so the ' +
      'Node column logs only `sync` and then throws a `ReferenceError`.',
    expectedOutput: {
      // Browser: sync, then microtask checkpoint, then the render-beat rAF, then the timer task.
      // Reasoned from the WHATWG HTML processing model (CI-pinned to Chromium in Phase 2).
      browser: ['sync', 'micro', 'raf', 'task'],
      node18: ['sync'], // then ReferenceError: requestAnimationFrame is not defined
      node10: ['sync'], // historical: same — rAF never existed in Node
    },
  },

  // ─── S6 ────────────────────────────────────────────────────────────────────
  {
    id: 's6-nested-timer-clamp',
    title: 'S6 · Nested setTimeout(0) clamping',
    verdict: 'BROWSER-ONLY',
    category: 'scenario',
    code: S6_CODE,
    defaultHost: 'browser',
    blurb: 'A browser quietly floors deeply-nested setTimeout(0) to 4ms. Node does not.',
    predictHint: 'Same output both runtimes — but does each tick really take 0ms in the browser?',
    explanation:
      'The console output is identical in both runtimes — `depth 1` … `depth 7`. ' +
      'The **behavioral** difference is the delay. The HTML spec says that once ' +
      'a chain of nested timers reaches **nesting level 5**, the browser clamps ' +
      'the effective timeout to a **4ms floor**, no matter what you pass. So in ' +
      'the browser the first four ticks are roughly immediate and ticks 5+ each ' +
      'cost ≥4ms — that is why a "0ms" recursive timer can crawl. Node imposes ' +
      'no such clamp; every nested timer stays sub-millisecond. The browser ' +
      'column shows a rising delay-floor meter; same logs, different real cost.',
    expectedOutput: {
      browser: [
        'depth 1',
        'depth 2',
        'depth 3',
        'depth 4',
        'depth 5',
        'depth 6',
        'depth 7',
      ],
      node18: [
        'depth 1',
        'depth 2',
        'depth 3',
        'depth 4',
        'depth 5',
        'depth 6',
        'depth 7',
      ],
      node10: [
        'depth 1',
        'depth 2',
        'depth 3',
        'depth 4',
        'depth 5',
        'depth 6',
        'depth 7',
      ], // historical: clamp is browser-only; Node order is version-independent
    },
  },

  // ─── Classic: starter ────────────────────────────────────────────────────────
  {
    id: 'classic-starter',
    title: 'Starter · sync, microtask, macrotask',
    verdict: 'SAME',
    category: 'classic',
    code: STARTER_CODE,
    defaultHost: 'browser',
    blurb: 'The three-line mental model: synchronous, then microtasks, then tasks.',
    predictHint: 'Four logs. Two run now, two run later — in what order?',
    explanation:
      'The smallest complete picture of the loop. `start` and `end` run ' +
      'synchronously. `queueMicrotask` schedules a **microtask**; `setTimeout` ' +
      'schedules a **task**. When the stack empties, all microtasks drain before ' +
      'any task, so the order is `start`, `end`, `microtask`, `timeout` — the ' +
      'same in every runtime. Once this clicks, every other example is a ' +
      'variation on it.',
    expectedOutput: {
      browser: ['start', 'end', 'microtask', 'timeout'],
      node18: ['start', 'end', 'microtask', 'timeout'],
      node10: ['start', 'end', 'microtask', 'timeout'], // historical: Layer-1 order is universal
    },
  },

  // ─── Classic: button demo ────────────────────────────────────────────────────
  {
    id: 'classic-button',
    title: 'Classic · The button click listener',
    verdict: 'BROWSER-ONLY',
    category: 'classic',
    code: BUTTON_CODE,
    defaultHost: 'browser',
    blurb: 'The canonical demo: attach a listener now, the loop runs the callback on click.',
    predictHint: 'When does "clicked!" log — at attach time, or only when you click?',
    explanation:
      'The 2014-era demo, done faithfully. Running the script attaches a click ' +
      'listener (a Web API registration) and logs `listener attached`. Then the ' +
      'loop goes **idle** — queues empty, waiting for an event. Nothing more ' +
      'happens until you *click*: the click enqueues a **task**, the loop picks ' +
      'it up, runs `onClick`, and logs `clicked!`. This is the browser host ' +
      '(Layer 2): DOM events and `addEventListener` have no equivalent in plain ' +
      'Node, so this is a browser-only program.',
    expectedOutput: {
      // 'listener attached' on load; 'clicked!' arrives only when the simulated click fires.
      browser: ['listener attached', 'clicked!'],
    },
  },

  // ─── Bug: the rejection that fires late ──────────────────────────────────────
  {
    id: 'bug-late-rejection',
    title: 'Bug · The rejection that fires late',
    verdict: 'SAME',
    category: 'bug',
    code: BUG_LATE_REJECTION_CODE,
    defaultHost: 'browser',
    symptom:
      'Your error log shows up *after* code you thought ran later — the catch ' +
      "block seems to fire 'too late', so cleanup runs out of order.",
    blurb: 'try/catch around await does catch the rejection — but a microtask later than you think.',
    predictHint: 'Does "caught: boom" print before or after "end"?',
    explanation:
      '`await` does not pause the world — it **suspends the async function and ' +
      'returns control** to the caller. So `load()` starts, hits the rejected ' +
      'await, and immediately yields back; `end` logs synchronously. The ' +
      'rejection is delivered to the `catch` as a **microtask**, which only runs ' +
      'once the synchronous code finishes. Result: `start`, `end`, then ' +
      "`caught: boom`. The catch absolutely works — it just runs on the " +
      'microtask turn, not inline. This is why "my error handler runs after the ' +
      'next line" confuses people: the handler is correct, the *timing* is the ' +
      'event loop.',
    expectedOutput: {
      browser: ['start', 'end', 'caught: boom'],
      node18: ['start', 'end', 'caught: boom'],
      node10: ['start', 'end', 'caught: boom'], // historical: Layer-1 await ordering is universal
    },
  },

  // ─── Bug: state that doesn't batch ───────────────────────────────────────────
  {
    id: 'bug-await-splits-atomic',
    title: "Bug · Why doesn't my update batch?",
    verdict: 'SAME',
    category: 'bug',
    code: BUG_AWAIT_SPLIT_CODE,
    defaultHost: 'browser',
    symptom:
      'Two handlers that "should" each see their own state both observe the ' +
      'final value — like a stale read or a lost update, but no race in sight.',
    blurb: 'An await splits one apparently-atomic function into two turns; shared state moves underneath.',
    predictHint: 'After the await, what value of count does each call see?',
    explanation:
      'Every `await` is a **suspension point**. `bump(\'A\')` runs its first line ' +
      '(`count` → 1) then yields at the await; `bump(\'B\')` runs its first line ' +
      '(`count` → 2) then yields. Only *after* the synchronous code (which logs ' +
      '`sync count = 2`) do the two continuations resume as microtasks — and by ' +
      'then `count` is already 2 for **both**. So both print `sees count = 2`. ' +
      'The function *looks* atomic, but the await tore it into a before-half and ' +
      'an after-half with everyone else able to run in between. This is the ' +
      'shape of most "my framework state did not batch the way I expected" bugs: ' +
      'the await let the world move.',
    expectedOutput: {
      browser: ['sync count = 2', 'A sees count = 2', 'B sees count = 2'],
      node18: ['sync count = 2', 'A sees count = 2', 'B sees count = 2'],
      node10: ['sync count = 2', 'A sees count = 2', 'B sees count = 2'], // historical: universal
    },
  },

  // ─── Bug: debounce/microtask flood starves a timer ───────────────────────────
  {
    id: 'bug-microtask-flood',
    title: 'Bug · The debounce that misbehaves under load',
    verdict: 'SAME',
    category: 'bug',
    code: BUG_MICROTASK_FLOOD_CODE,
    defaultHost: 'browser',
    symptom:
      'Under heavy promise churn your 0ms timer (or debounce flush) keeps ' +
      'getting pushed back — it fires far later than the delay you set.',
    blurb: 'Microtasks always run to completion before the next task, so a promise chain can hold a timer hostage.',
    predictHint: 'The timer is queued first. Does it run before or after the promise chain?',
    explanation:
      'The `setTimeout` is registered *before* the promise chain starts, so you ' +
      'might expect it to win. It does not. The microtask queue is drained ' +
      '**completely** before the loop runs the next task — and `flood` keeps ' +
      'queuing a fresh microtask from inside each microtask. The engine has to ' +
      'exhaust that whole chain (`flood(5)` → `flood(4)` → … → `flood(0)`) ' +
      'before `timer fired` gets a turn. A real recursive promise loop never ' +
      'lets the timer run at all — the queue never empties. This is why a ' +
      'debounce built on promise microtasks "misbehaves under load": the timer ' +
      'keeps losing to the microtask backlog.',
    expectedOutput: {
      browser: ['schedule timer', 'sync done', 'timer fired'],
      node18: ['schedule timer', 'sync done', 'timer fired'],
      node10: ['schedule timer', 'sync done', 'timer fired'], // historical: universal Layer-1 rule
    },
  },

  // ─── Bug: the loop that freezes the page (sync vs microtask vs task chunking) ─
  {
    id: 'bug-blocking-loop',
    title: 'Bug · The loop that freezes the page',
    verdict: 'SAME',
    category: 'bug',
    code: BUG_BLOCKING_LOOP_CODE,
    defaultHost: 'browser',
    symptom:
      'A long synchronous loop locks the UI: clicks, animation, even a queued ' +
      '0ms timer all stall until the loop finishes.',
    blurb: 'Synchronous work owns the one thread — nothing on the loop runs until the stack empties.',
    predictHint: 'The timer is set before the loop. Can it run while the loop is spinning?',
    explanation:
      'There is one thread. While the `while` loop spins, the call stack is ' +
      "**never empty**, so the event loop cannot advance — the `setTimeout` " +
      'callback is stuck waiting even though its 0ms delay elapsed long ago. ' +
      'Only when the synchronous loop returns and the stack drains does the ' +
      'timer get its turn. That is the freeze: the loop did not "block the ' +
      'timer", it blocked *the entire loop*. The fix is to yield — break the ' +
      'work into chunks scheduled with `setTimeout`, which hands control back to ' +
      'the loop between chunks (see "The await that does NOT yield" for the ' +
      'subtle trap when you reach for promises instead).',
    expectedOutput: {
      browser: ['loop done (blocked the loop the whole time)', 'I wanted to run during the loop'],
      node18: ['loop done (blocked the loop the whole time)', 'I wanted to run during the loop'],
      node10: ['loop done (blocked the loop the whole time)', 'I wanted to run during the loop'], // historical: universal
    },
  },

  // ─── Bug: await Promise.resolve() in a loop still starves the task queue ──────
  {
    id: 'bug-await-does-not-yield',
    title: 'Bug · The await that does NOT yield',
    verdict: 'SAME',
    category: 'bug',
    code: BUG_AWAIT_CHUNK_CODE,
    defaultHost: 'browser',
    symptom:
      'You "chunked" heavy work with `await Promise.resolve()` to keep the page ' +
      'responsive — and it still janks. Rendering and timers never get a turn.',
    blurb: 'await Promise.resolve() yields to microtasks, not to the event loop — the page still cannot paint.',
    predictHint: 'Does the timer sneak in between the chunks, or only after all of them?',
    explanation:
      'A tempting "fix" for the freezing loop: sprinkle `await ' +
      'Promise.resolve()` between chunks so the function yields. But it yields ' +
      'to the **microtask queue**, and microtasks all run before the loop ' +
      'reaches the next **task** — or before it renders. So all four chunks run ' +
      'back to back, and only then does the `setTimeout` task (or a paint) get a ' +
      'turn: `chunk 0..3` then `the loop got a turn`. To actually unblock the ' +
      'loop you must yield with a **task** (`setTimeout`) — a macrotask boundary ' +
      'is what lets timers and rendering interleave. Awaiting a microtask feels ' +
      'like yielding but starves the very things you were trying to keep alive.',
    expectedOutput: {
      browser: ['sync done', 'chunk 0', 'chunk 1', 'chunk 2', 'chunk 3', 'the loop got a turn'],
      node18: ['sync done', 'chunk 0', 'chunk 1', 'chunk 2', 'chunk 3', 'the loop got a turn'],
      node10: ['sync done', 'chunk 0', 'chunk 1', 'chunk 2', 'chunk 3', 'the loop got a turn'], // historical: universal
    },
  },

  // ─── Bug: process.nextTick starvation (Node) ─────────────────────────────────
  {
    id: 'bug-nexttick-starvation',
    title: 'Bug · process.nextTick starvation',
    verdict: 'NODE-ONLY',
    category: 'bug',
    code: BUG_NEXTTICK_STARVE_CODE,
    defaultHost: 'node',
    symptom:
      'In Node, a timer (or any I/O callback) mysteriously never fires while a ' +
      'recursive `process.nextTick` runs — the loop appears stuck.',
    blurb: 'nextTick runs before the loop advances at all, so a recursive nextTick can starve every timer and I/O.',
    predictHint: 'The timer is queued first. When does it finally fire relative to the nextTick chain?',
    explanation:
      'Node drains the **nextTick queue** completely between every step of the ' +
      'event loop — *before* it advances to the next phase, before timers, ' +
      'before I/O. A `process.nextTick` that re-arms itself therefore keeps the ' +
      'loop pinned: the `setTimeout` cannot run until the nextTick chain finally ' +
      'stops (`nextTick 1..4`, then `timeout (starved)`). Make that chain ' +
      "unbounded and the timer *never* fires — classic Node starvation. It is " +
      'the Node-specific cousin of the microtask flood: a higher-priority queue ' +
      'monopolizing the one thread. `process.nextTick` is Node-only, so there is ' +
      'no browser column here.',
    expectedOutput: {
      node18: ['sync done', 'nextTick 1', 'nextTick 2', 'nextTick 3', 'nextTick 4', 'timeout (starved)'],
      node10: ['sync done', 'nextTick 1', 'nextTick 2', 'nextTick 3', 'nextTick 4', 'timeout (starved)'], // historical: nextTick precedence predates v11
      // browser: ReferenceError (process is not defined) — omitted
    },
  },
]

/** Look up an example by id; throws on unknown id (catalog is closed). */
export function getExample(id: string): Example {
  const found = EXAMPLES.find((e) => e.id === id)
  if (!found) throw new Error(`Unknown example: ${id}`)
  return found
}

/** Examples in a given category, in catalog order. */
export function examplesByCategory(category: Example['category']): Example[] {
  return EXAMPLES.filter((e) => e.category === category)
}
