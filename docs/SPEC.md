# Build Prompt — "RunLoop": a modern, faithful JavaScript runtime visualizer

> Paste this entire file into Claude Code from an empty repo. It is self-contained — it is the
> only spec. Build a browser-based, Vercel-deployed tool that lets developers *see* how their
> JavaScript actually executes, and how the same code behaves differently in a browser vs Node.

---

## 1. What you're building and why it must not be "another Loupe"

A web app where a developer writes/pastes JavaScript and watches it execute step by step —
call stack, Web APIs, task (macro) queue, microtask queue, and the event loop — with smooth
animation, plus a **side-by-side Browser vs Node.js** comparison of the same code.

There are already a dozen event-loop animations (most are pretty but curated/faked, browser-only,
and ES5-ish). Do **not** clone Philip Roberts' 2014 Loupe or rebuild that class of toy. Our four
differentiators — build to these or the project has no reason to exist:

1. **Faithful real execution.** Run the user's *actual* code in a real modern JS engine
   (QuickJS-WASM), so Promise / `async`/`await` / generator ordering is the engine's real
   behavior — never hand-simulated. This is the thing competitors fake.
2. **Rigorous runtime comparison.** Browser vs Node vs *Node version* (the v11 microtask change),
   with automatic divergence markers and a per-run verdict (Identical / Differs / Runtime-only).
3. **Predict-then-run learning mode.** Before running, the user predicts the console output;
   the tool reveals the real order and highlights exactly where their mental model broke. (Research
   on these tools is unanimous: the learning is in the gap between prediction and reality.)
4. **Bugs, not trivia.** Examples connect ordering to real symptoms devs hit (a rejection that
   "fires late," state that doesn't batch, a debounce that misbehaves under load).

Audience: working developers. Correctness > features > polish — but polish matters a lot here.

## 2. Verify current docs BEFORE coding (do not trust training data on versions/APIs)

The web moves; confirm these against current official docs and pin exact versions in
`package.json`, then note what you pinned:
- `quickjs-emscripten` — confirm `newQuickJSAsyncWASMModule`, host-function binding,
  `runtime.executePendingJobs(maxJobsToExecute)` (the max-jobs arg is what enables stepping
  microtasks one at a time), `shouldInterrupt`/`memoryLimitBytes`, and worker usage.
- React 19 + Vite + `@tailwindcss/vite` (Tailwind v4) + shadcn/ui (new-york; `sonner` not toast;
  `data-slot`; no forwardRef) — confirm the current init flow.
- `motion` (Framer Motion) — confirm `layout`, `AnimatePresence`, shared `layoutId` on React 19.
- CodeMirror 6 (`@codemirror/lang-javascript`), Zustand, Vitest, Playwright.
- Vercel static deploy for a Vite SPA.
If any API here is stale, adapt and tell me what changed. Package manager: pnpm.

## 3. The mental model the engine and UI must encode (two layers)

- **Layer 1 — the language (ECMAScript).** Call stack + Promise-job (microtask) queue. A job runs
  only when the execution-context stack is empty. **Identical in browser and Node** — `async/await`
  and `.then` ordering never differ by runtime. → We get this *for free* from QuickJS.
- **Layer 2 — the host (the runtime).** The event loop, timers, I/O, rendering, and which APIs
  exist. Browser host = WHATWG HTML spec; Node host = libuv. **This is where runtimes diverge.**
  → We implement this ourselves as a pluggable host scheduler on top of QuickJS.

## 4. Architecture

```
Main thread (React 19)                 Web Worker
┌───────────────────────────┐          ┌─────────────────────────────────────────────┐
│ CodeMirror editor          │  code →  │ QuickJS-WASM VM (real ES2023 execution)       │
│ Zustand store (reduces     │ control→ │  • host fns: console, setTimeout/Interval,    │
│   RuntimeEvent[] → state)  │          │    queueMicrotask, (Node) process.nextTick/   │
│ Motion-animated regions    │ ←events  │    setImmediate, (Browser) rAF/addEventListener│
│ Playback + predict UI      │          │  • HostScheduler: BrowserHost | NodeHost      │
└───────────────────────────┘          │  • driver loop drives the event loop, calling │
                                        │    executePendingJobs(1) to step microtasks   │
                                        │  • Babel/Acorn instrumentation of user source  │
                                        │    ONLY for observability (stack frames + line)│
                                        └─────────────────────────────────────────────┘
```

Key decisions (these are the spec, not suggestions):
- **Execution core = QuickJS-WASM (`quickjs-emscripten`) inside a Web Worker.** Real engine →
  faithful semantics; WASM + memory/time limits → safe sandbox; worker → never blocks the UI.
- **We own the event loop.** QuickJS has no host loop. Provide `setTimeout`, `setInterval`,
  `queueMicrotask`, `console`, and (per host) `process.nextTick`/`setImmediate` or
  `requestAnimationFrame`/DOM events as host functions that enqueue into *our* queues. A driver
  loop then: run sync to completion → drain microtasks via `executePendingJobs(1)` step-by-step
  (emitting one event per job) → run one macrotask → repeat, following the host's rules.
- **Microtask semantics come from QuickJS (real); macrotask scheduling/phases come from the
  HostScheduler.** Pluggable: `BrowserHost` (single task queue → microtask checkpoint → render
  step; 4ms nested-timer clamp at depth ≥5) vs `NodeHost` (libuv phase ring timers→pending→poll→
  check→close; `nextTick` queue drained before microtasks; **version flag** `drainMode =
  'per-callback'` (Node ≥11) | `'per-phase'` (Node <11)).
- **Instrumentation is for animation only.** Use Babel (`@babel/parser` + a small transform) or
  Acorn to inject hooks that emit `STACK_PUSH/POP` and current line. It must NOT change semantics
  (QuickJS owns semantics). This de-risks the hardest classic failure (faking async ordering).
- **Side-by-side = run the same program through both HostSchedulers and diff the event streams.**
  The first point the two `seq` streams differ is a divergence marker.

Fallback (only if QuickJS step granularity proves insufficient for in-stack stepping): document it
and ask me before switching to the heavier "instrument + virtual scheduler" approach.

## 5. The frozen event contract (Phase 0 — define, freeze, build mocks against it)

```ts
// src/contract/runtime-events.ts — single source of truth; worker produces, UI consumes.
export type RuntimeEvent =
  | { t:'STACK_PUSH'; seq:number; id:string; name:string; line:number }
  | { t:'STACK_POP';  seq:number; id:string }
  | { t:'WEBAPI_ADD'; seq:number; id:string; kind:'timeout'|'interval'|'event'|'fetch'|'raf'; label:string; line:number; delayMs?:number }
  | { t:'WEBAPI_DONE'; seq:number; id:string }
  | { t:'TASK_ENQUEUE'; seq:number; id:string; label:string; fromWebApi?:string }
  | { t:'TASK_DEQUEUE'; seq:number; id:string }
  | { t:'MICROTASK_ENQUEUE'; seq:number; id:string; label:string }
  | { t:'MICROTASK_DEQUEUE'; seq:number; id:string }
  | { t:'NEXTTICK_ENQUEUE'; seq:number; id:string; label:string }      // Node
  | { t:'NEXTTICK_DEQUEUE'; seq:number; id:string }                    // Node
  | { t:'PHASE_ENTER'; seq:number; phase:'timers'|'pending'|'poll'|'check'|'close' } // Node
  | { t:'RENDER_STEP'; seq:number }                                    // Browser
  | { t:'LOOP_TICK'; seq:number; phase:'check-stack'|'drain-micro'|'run-task'|'idle'; why:string }
  | { t:'CONSOLE'; seq:number; level:'log'|'warn'|'error'; args:string[]; line:number }
  | { t:'EVAL_START'; seq:number } | { t:'EVAL_DONE'; seq:number }
  | { t:'RUNTIME_ERROR'; seq:number; api?:string; message:string; line?:number };

export type ControlMsg =
  | { type:'run'; code:string; host:'browser'|'node'; nodeVersion?:'10'|'18'; mode:'auto'|'step'; speed:number }
  | { type:'step' } | { type:'pause' } | { type:'resume' } | { type:'reset' } | { type:'simulate-event'; id:string };
export type WorkerMsg = { type:'events'; batch:RuntimeEvent[] } | { type:'awaiting-step' } | { type:'finished' };
```
Every event has a monotonic `seq` and (where meaningful) a source `line` for editor highlighting.
`LOOP_TICK.why` carries the one-line human explanation the UI shows ("stack empty → draining microtasks").

## 6. Runtime comparison — scenario catalog (also the engine's regression tests)

Verdict tags drive the UI badge: `SAME` · `DIFFERS` · `VERSION` · `NODE-ONLY` · `BROWSER-ONLY`.
**Ground-truth rule:** outputs are captured by executing each snippet in *real* Chromium (Playwright)
and *real* Node (≥18) in CI and stored as fixtures — never hand-authored. The Node-<11 column is
sourced from documented behavior and must be code-commented "historical, not CI-verified."

- **S1 `SAME` — microtask beats macrotask:** `log A; setTimeout(log B,0); Promise.resolve().then(log C); log D` → `A D C B` in both. Teaches Layer-1 universality.
- **S2 `DIFFERS`/`VERSION` — microtask queued inside the first of two timers:**
  `setTimeout(()=>{log t1; Promise.resolve().then(log p)},0); setTimeout(log t2,0)`
  → Browser & Node≥11: `t1 p t2`; Node<11: `t1 t2 p`. Expose a **Node 10 / ≥11 toggle** here. Headline demo.
- **S3 `NODE-ONLY` — priority ladder:** `setImmediate`, `Promise.then`, `process.nextTick`, sync logs
  → Node: nextTick > promise > setImmediate; Browser: `ReferenceError` (greyed column + badge).
- **S4 `NODE-ONLY` + non-deterministic — `setTimeout(0)` vs `setImmediate`:** order varies at top level,
  but `setImmediate` is deterministically first inside an I/O callback — animate the phase ring to show *why*.
- **S5 `BROWSER-ONLY` — `requestAnimationFrame` & the render step:** rAF runs in the render beat after the
  microtask checkpoint; undefined in Node.
- **S6 `BROWSER-ONLY` behavior — nested-timer clamping:** browser floors nested `setTimeout(…,0)` to ≥4ms at
  depth ≥5; Node doesn't. Show a rising delay-floor meter in the browser column only.

If user code calls an API the selected runtime lacks, surface the real `RUNTIME_ERROR` — never fake it.

## 7. Visualization & UX (this is where "better" is won)

Regions (animate item movement with Motion shared `layoutId` so the *same* token travels
Web API → queue → call stack — that's the "aha"):
- Editor (CodeMirror, current-line highlight from `line`), Call Stack (LIFO), Web APIs (in-flight),
  Task Queue + Microtask Queue (+ nextTick queue in Node), Console.
- **Browser host view:** microtask-checkpoint beat + a distinct render-step beat.
- **Node host view:** an animated **libuv phase ring** (timers→pending→poll→check→close) + nextTick/micro queues.
- **Event-loop indicator** with a live "why this ran next" caption from `LOOP_TICK.why`.
- Color system: macrotasks / microtasks / nextTick / Web-API each visually distinct and consistent.

Controls & modes:
- Runtime selector: Browser · Node · **Side-by-side** (two synced columns, one editor, one timeline).
- Node-version toggle (10 / ≥18). Playback: run / pause / **step** / step-back / speed (0.5–4x) / timeline scrubber / reset.
- **Predict-then-run:** optional "Predict the console output" panel before running; on run, diff the
  prediction against reality and highlight the first divergence. Make this prominent — it's the core teaching loop.
- **Divergence markers:** in side-by-side, pin "⚡ behavior differs here" on the timeline with a one-line reason.
- Scenario gallery: S1–S6 + the classic button/`setTimeout` demo + bug-connected examples, each pre-tagged with its verdict.
- Accessibility: full keyboard stepping; honor `prefers-reduced-motion` (cross-fade instead of motion); readable contrast.
- Shareable state: encode code + host + version in the URL (base64); deep-link round-trips.

## 8. Orchestration — phases & parallel agents (stop and report at each ▰)

**Phase 0 — you, solo, sequential (NO parallel work until this is frozen):**
scaffold (Vite+React19+TS+Tailwind4+shadcn+Motion+Zustand+CodeMirror+Vitest+Playwright, Vercel-ready);
write & FREEZE `src/contract/runtime-events.ts`; write `src/contract/mock-stream.ts` (fixtures for S1, S2,
button demo); write the Zustand reducer; write S1–S6 as failing specs. ▰ **GATE 0:** show me the frozen
contract + a smoke render off mocks. Wait for OK.

**Phase 1 — launch 4 subagents in parallel (Task tool), each depends ONLY on `src/contract/`, strict dir ownership:**
- **A — Engine** (`src/engine/**`, hardest, internally sequential — ONE agent): QuickJS-WASM worker +
  host functions + driver loop + `BrowserHost`/`NodeHost` + version drain flag + observability instrumentation.
  Emits real `RuntimeEvent`s; must pass S1–S6.
- **B — Visualization** (`src/viz/**`): all regions, libuv phase ring, render beat, Motion animations, off mocks.
- **C — Editor/playback/predict** (`src/editor/**`,`src/controls/**`): CodeMirror, controls, runtime + version
  toggles, predict-then-run, URL share, scenario gallery wiring.
- **D — Content** (`src/examples/**`,`src/content/**`, README, landing): S1–S6 + bug-connected examples + explanations.
▰ **GATE 1:** each green in isolation; engine passes S1–S6 standalone.

**Phase 2 — you, solo:** integrate real engine; build side-by-side via stream diff; generate real-runtime
ground-truth fixtures + wire CI; tune pacing/reduced-motion/keyboard/perf; deploy to Vercel. ▰ **GATE 2:** acceptance green; show deployed URL.

## 9. Scope, security, performance

- **v1 language scope:** functions/arrows, `console.*`, `setTimeout/setInterval/clearTimeout`, `Promise`+`.then/.catch/.finally`,
  `async/await`, `queueMicrotask`, generators (best effort), and (Node) `process.nextTick`/`setImmediate`, (browser)
  `requestAnimationFrame` + `addEventListener` on the demo button. Out of scope → friendly parse/runtime error, never a hang.
- **Security:** QuickJS memory + time limits; microtask-flood cap; no network from the VM; instrumentation cannot escape the worker.
- **Performance:** lazy-load the WASM module; keep the VM in the worker; target 60fps animation; cap visualized item counts with a "fast-forward" affordance for huge loops.

## 10. Definition of done

- Paste arbitrary in-scope code; correct animated execution in Browser, Node, and Side-by-side.
- S1–S6 match real Chromium + real Node in CI; Node-version toggle visibly changes S2; unsupported APIs show real `ReferenceError`.
- Microtask vs macrotask vs nextTick visually distinct; predict-then-run diffs prediction vs reality; share-URL round-trips; reduced-motion + keyboard stepping work.
- Deployed on Vercel. A developer who's never seen it understands the event loop **and** one real browser-vs-Node difference after a single session.

## 11. Working agreement
Commit at each gate, reviewable diffs. TDD against the scenario catalog. When an ambiguous decision
isn't covered here, state options + your recommendation and ask me — don't silently pick. Verify current
docs first (§2). Start now with Phase 0; stop at GATE 0.
