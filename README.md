# cs-visualizer

Visualizers for computer science concepts, built one topic at a time.

> **Current topic: RunLoop** — a faithful JavaScript runtime visualizer.
> Future topics (Git internals, data structures, operating systems) will live
> as sibling modules under the same umbrella.

---

## RunLoop — see your JavaScript actually run

Write or paste JavaScript and watch it execute step by step — call stack, Web
APIs, task (macro) queue, microtask queue, and the event loop — with smooth
animation, plus a **side-by-side Browser vs Node.js** comparison of the same
code.

There are already plenty of event-loop animations. Most are pretty but
**curated or faked**, browser-only, and ES5-ish. RunLoop earns its place on
four differentiators:

1. **Faithful real execution.** Your *actual* code runs in a real modern JS
   engine (QuickJS-WASM). Promise / `async`/`await` / generator ordering is the
   engine's genuine behavior — never hand-simulated. This is the thing
   competitors fake.
2. **Rigorous runtime comparison.** Browser vs Node vs *Node version* (the v11
   microtask-drain change), with automatic divergence markers and a per-run
   verdict: `SAME` · `DIFFERS` · `VERSION` · `NODE-ONLY` · `BROWSER-ONLY`.
3. **Predict-then-run.** Predict the console output before running; the tool
   reveals the real order and highlights exactly where your mental model broke.
   The learning is in that gap.
4. **Bugs, not trivia.** Examples tie ordering rules to real symptoms — a
   rejection that fires late, state that won't batch, a debounce that melts
   under load, a Node timer starved by `nextTick`.

Audience: working developers. Correctness > features > polish — but polish
matters a lot here.

## The two-layer mental model

RunLoop encodes one idea everywhere:

- **Layer 1 — the language (ECMAScript).** Call stack + microtask queue. A
  microtask runs only when the stack is empty, and the whole microtask queue
  drains before the next task. **Identical in every runtime** — we get it for
  free from the real engine.
- **Layer 2 — the host (the runtime).** The event loop, timers, I/O, rendering,
  and which APIs even exist. Browser (WHATWG HTML) vs Node (libuv phases +
  `nextTick` + `setImmediate`). **This is where runtimes diverge** — we
  implement it as a pluggable host scheduler on top of the engine.

## Architecture

```
Main thread (React 19)                 Web Worker
┌───────────────────────────┐          ┌─────────────────────────────────────────────┐
│ CodeMirror editor          │  code →  │ QuickJS-WASM VM (real ES2023 execution)       │
│ Zustand store (reduces     │ control→ │  • host fns: console, setTimeout/Interval,    │
│   RuntimeEvent[] → state)  │          │    queueMicrotask, (Node) nextTick/setImmediate│
│ Motion-animated regions    │ ←events  │  • HostScheduler: BrowserHost | NodeHost      │
│ Playback + predict UI      │          │  • driver loop steps microtasks one at a time │
└───────────────────────────┘          │  • Acorn/Babel instrumentation (observe only) │
                                        └─────────────────────────────────────────────┘
```

Decisions that are load-bearing:

- **Execution core = QuickJS-WASM in a Web Worker.** Real engine → faithful
  semantics; WASM + memory/time limits → safe sandbox; worker → never blocks the
  UI.
- **We own the event loop.** QuickJS has no host loop, so `setTimeout`,
  `queueMicrotask`, `console`, and the per-host APIs are host functions that
  enqueue into *our* queues. A driver loop runs sync to completion → drains
  microtasks step by step → runs one macrotask → repeats, following the host's
  rules.
- **Microtask semantics come from QuickJS (real); macrotask/phase scheduling
  comes from the HostScheduler.** `BrowserHost` (single task queue → microtask
  checkpoint → render step; 4ms nested-timer clamp) vs `NodeHost` (libuv phase
  ring; `nextTick` drained before microtasks; version flag for the ≥11 drain
  change).
- **The frozen event contract** (`src/contract/runtime-events.ts`) is the only
  thing that crosses the worker ↔ UI boundary. The worker produces
  `RuntimeEvent`s; the UI consumes them. Side-by-side comparison = run the same
  program through both hosts and diff the two event streams.

## Scenario catalog

S1–S6 (`src/examples/catalog.ts`, mirrored by the engine's regression suite in
`src/engine/scenarios.test.ts`) double as the teaching gallery **and** the
ground-truth tests:

| ID  | Verdict        | What it shows |
| --- | -------------- | ------------- |
| S1  | `SAME`         | Microtask beats macrotask — Layer-1 universality |
| S2  | `VERSION`      | Microtask inside the first of two timers — the Node 10 vs ≥11 headline |
| S3  | `NODE-ONLY`    | `nextTick` > promise > `setImmediate` priority ladder |
| S4  | `NODE-ONLY`    | `setTimeout(0)` vs `setImmediate` — a top-level toss-up, deterministic inside I/O |
| S5  | `BROWSER-ONLY` | `requestAnimationFrame` runs in the render beat |
| S6  | `BROWSER-ONLY` | Nested `setTimeout(0)` clamped to ≥4ms in the browser |

Plus the classic button/`setTimeout` demos and a set of **bug-connected**
examples (late rejection, await-splits-atomic, microtask flood, blocking loop,
the await that doesn't yield, `nextTick` starvation).

Ground-truth outputs are captured from **real Chromium (Playwright) + real Node
(≥18)** in CI — never hand-authored. The Node-<11 columns are sourced from
documented behavior and flagged historical (Node 10 is EOL).

## Stack

pnpm · Vite · React 19 · TypeScript · Tailwind v4 (`@tailwindcss/vite`) ·
shadcn/ui (new-york) · `quickjs-emscripten` (in a Web Worker) · `motion` ·
Zustand · CodeMirror 6 · Acorn · Vitest (unit) · Playwright (e2e +
ground-truth fixtures) · deployed on Vercel as a static SPA.

## Project structure

```
docs/SPEC.md           The single authoritative spec — read it first.
src/contract/          FROZEN worker ↔ UI boundary: runtime-events.ts + mock-stream.ts
src/engine/            QuickJS-WASM worker, host functions, driver loop, hosts (Agent A)
src/viz/               Call stack, queues, libuv phase ring, render beat, animations (Agent B)
src/editor/, src/controls/   CodeMirror, playback, predict-then-run, URL share (Agent C)
src/examples/          The example catalog (S1–S6, classics, bug-connected) + guardrail tests
src/content/           Two-layer explanations, glossary, Node-v11 story, landing copy
src/state/             Zustand store reducing RuntimeEvent[] → view state
```

## Dev

```bash
pnpm install
pnpm dev        # Vite dev server
pnpm test       # Vitest (unit)
pnpm build      # tsc -b && vite build
pnpm lint       # eslint
```

## Status

Built in the open, phase by phase (see `docs/SPEC.md` §8):

- **Phase 0 — done.** Scaffold, the **frozen** event contract, mock event
  streams, the Zustand reducer, and the failing S1–S6 specs.
- **Phase 1 — in progress.** Four parallel workstreams against the contract:
  Engine, Visualization, Editor/controls, and Content (examples + explanations
  + this README). What's wired up today is the contract, the mocks, the example
  catalog, and the teaching content; the real engine, the animated regions, and
  the editor/playback UI are under active construction.
- **Phase 2 — not started.** Integration, side-by-side stream diff, real-runtime
  CI fixtures, polish, and Vercel deploy.

In short: the *contract and content* are real; the *engine and UI* are being
built. No vapor — if it isn't listed as done above, assume it's in flight.

## License

No license yet — **all rights reserved**. Don't redistribute until a license is
added.
