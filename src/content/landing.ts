/**
 * Landing-page copy as typed data (SPEC.md §1 + §7). The UI owns layout;
 * this owns the words. Lead with the differentiator: RunLoop runs your
 * *actual* code in a real engine — it is not a canned animation.
 *
 * Voice: working developers. Precise, a little wry, zero fluff.
 */

export interface Differentiator {
  /** Short label for a card heading. */
  title: string
  /** One-sentence promise. */
  blurb: string
  /** A bit more, for a card body or tooltip. */
  detail: string
}

export interface HowItWorksStep {
  title: string
  blurb: string
}

export interface LandingCopy {
  hero: {
    /** Lead line — the differentiator, not a feature list. */
    tagline: string
    /** Supporting sentence. */
    subhead: string
    /** Primary / secondary CTA labels. */
    primaryCta: string
    secondaryCta: string
  }
  differentiators: Differentiator[]
  howItWorks: {
    heading: string
    steps: HowItWorksStep[]
  }
  /** Honest status line — no vapor. */
  statusNote: string
}

export const LANDING: LandingCopy = {
  hero: {
    tagline: 'See your JavaScript actually run — not a cartoon of it.',
    subhead:
      'RunLoop executes your real code in a real engine (QuickJS-WASM) and ' +
      'animates the call stack, queues, and event loop — then shows you, ' +
      'side by side, how the same code behaves in a browser versus Node.',
    primaryCta: 'Run an example',
    secondaryCta: 'Paste your own code',
  },

  differentiators: [
    {
      title: 'Faithful real execution',
      blurb: 'Your actual code runs in a real JS engine. Nothing is hand-simulated.',
      detail:
        'Promise, async/await, and generator ordering is whatever the engine ' +
        '(QuickJS-WASM) genuinely does — the exact thing every other ' +
        'event-loop animation fakes.',
    },
    {
      title: 'Rigorous runtime comparison',
      blurb: 'Browser vs Node vs Node version, with automatic divergence markers.',
      detail:
        'Run the same program through two host schedulers and diff the event ' +
        'streams. The first point they differ gets pinned on the timeline, ' +
        'with a per-run verdict: Identical, Differs, or Runtime-only.',
    },
    {
      title: 'Predict-then-run',
      blurb: 'Guess the console output first; see exactly where your model broke.',
      detail:
        'The learning is in the gap between what you predicted and what really ' +
        'happened. RunLoop highlights the first divergence between the two.',
    },
    {
      title: 'Bugs, not trivia',
      blurb: 'Every example ties an ordering rule to a real symptom you have hit.',
      detail:
        'A rejection that fires late, state that will not batch, a debounce ' +
        'that melts under load, a Node timer starved by nextTick. This is why ' +
        'your toast shows before the data lands.',
    },
  ],

  howItWorks: {
    heading: 'How it works',
    steps: [
      {
        title: 'A real engine, in a worker',
        blurb:
          'Your code runs in QuickJS-WASM inside a Web Worker — real ES2023 ' +
          'semantics, sandboxed with memory and time limits, never blocking ' +
          'the UI.',
      },
      {
        title: 'A pluggable host scheduler',
        blurb:
          'Microtask order comes from the engine; macrotask and phase ' +
          'scheduling come from a swappable host — BrowserHost or NodeHost ' +
          '(with the Node ≥11 microtask flag) — so the comparison is honest.',
      },
      {
        title: 'Predict, then watch',
        blurb:
          'Call the output before you run. RunLoop replays the real event ' +
          'stream step by step and marks where reality and your prediction ' +
          'parted ways.',
      },
    ],
  },

  statusNote:
    'Built in the open, one phase at a time. The frozen event contract and ' +
    'scenario catalog are done; the engine, visualization, and editor are ' +
    'under active construction. See the README for what is wired up today.',
}
