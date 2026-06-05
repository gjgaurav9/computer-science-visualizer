# cs-visualizer

A visualizer for computer science concepts. **Current focus: "RunLoop"** — a faithful JavaScript
runtime visualizer (event loop, call stack, micro/macrotask queues, Browser vs Node comparison).
Future topics planned under the same umbrella: Git internals, data structures, operating systems.
Architect for that future (the JS visualizer should eventually live as one module/route among
several), but do NOT build abstractions for unbuilt topics yet.

## The spec

**`docs/SPEC.md` is the single, complete, authoritative spec for the JS visualizer.**
Read it in full before doing any work. Key points you must not violate:

- Execution must be **real** (QuickJS-WASM in a Web Worker) — never hand-simulated async ordering.
- Microtask semantics come from QuickJS; macrotask/phase scheduling from a pluggable
  `HostScheduler` (`BrowserHost` | `NodeHost`, with Node version drain-mode flag).
- The event contract in SPEC.md §5 (`src/contract/runtime-events.ts`) is **frozen** once written
  in Phase 0 — worker produces, UI consumes, nothing else crosses that boundary.
- Scenario catalog S1–S6 (SPEC.md §6) doubles as the regression suite; ground-truth fixtures come
  from real Chromium (Playwright) + real Node in CI, never hand-authored.
- Verify current docs before coding (SPEC.md §2) — do not trust training data on library APIs.

## Build process (from SPEC.md §8 — follow it)

- **Phase 0** (solo, sequential): scaffold + freeze contract + mocks + Zustand reducer + failing
  S1–S6 specs. Stop at **GATE 0** and wait for user OK.
- **Phase 1**: 4 parallel subagents (Engine / Viz / Editor+controls / Content), strict directory
  ownership, all depending only on `src/contract/`. Stop at **GATE 1**.
- **Phase 2** (solo): integration, side-by-side diff, CI fixtures, polish, Vercel deploy. **GATE 2**.
- Commit at each gate with reviewable diffs. TDD against the scenario catalog.
- Ambiguity not covered by the spec → state options + recommendation and ask; don't silently pick.

## Stack (pin exact versions after verifying current docs)

- pnpm · Vite · React 19 · TypeScript · Tailwind v4 (`@tailwindcss/vite`) · shadcn/ui (new-york)
- `quickjs-emscripten` (in a Web Worker) · `motion` · Zustand · CodeMirror 6
- Vitest (unit) · Playwright (e2e + ground-truth fixture generation)
- Deploy: Vercel static SPA

## Repo conventions

- **Git identity (personal repo):** `gjgaurav9 <gjgaurav9@gmail.com>` — applied automatically
  via a directory-scoped include (`~/Desktop/my_projects/.gitconfig`); do not override it.
  **No Claude co-author/attribution lines in commit messages.**
- Branch: `main`. No remote configured yet.
- Directory ownership (Phase 1): `src/engine/**`, `src/viz/**`, `src/editor/**` + `src/controls/**`,
  `src/examples/**` + `src/content/**`. `src/contract/**` is shared and frozen.
- Correctness > features > polish — but polish matters a lot for this project.
