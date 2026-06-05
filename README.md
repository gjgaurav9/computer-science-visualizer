# cs-visualizer

Visualizers for computer science concepts, built one topic at a time.

## Current: RunLoop — a faithful JavaScript runtime visualizer

Watch your *actual* JavaScript execute step by step — call stack, Web APIs, task queue,
microtask queue, and the event loop — with a side-by-side **Browser vs Node.js** comparison
of the same code.

What sets it apart from the usual event-loop animations:

1. **Faithful real execution** — code runs in a real JS engine (QuickJS-WASM), so
   Promise / `async`/`await` ordering is the engine's real behavior, never hand-simulated.
2. **Rigorous runtime comparison** — Browser vs Node vs Node *version* (the v11 microtask
   change), with automatic divergence markers.
3. **Predict-then-run** — predict the console output first; the tool shows exactly where
   your mental model broke.
4. **Bugs, not trivia** — examples tied to real symptoms developers actually hit.

📄 Full spec: [`docs/SPEC.md`](docs/SPEC.md)

## Roadmap

- **JavaScript runtime visualizer** (in progress)
- Git internals
- Data structures & algorithms
- Operating systems

## Status

Pre-scaffold. Repo contains the spec and project context (`CLAUDE.md`); Phase 0 (scaffold +
frozen event contract) is the next step — see `docs/SPEC.md` §8.
