/**
 * The two-layer mental model (SPEC.md §3) as structured teaching content,
 * plus a glossary and the Node v11 change story.
 *
 * Exported as typed data — titles + simple-markdown bodies (paragraphs, code
 * spans, **bold**) — so any renderer (a panel, a tooltip, a docs page) can
 * present it without coupling to a component. No JSX here on purpose.
 *
 * Voice: working developers. Connect ordering rules to the symptoms they cause.
 */

export interface Layer {
  id: 'language' | 'host'
  /** e.g. "Layer 1" */
  badge: string
  title: string
  /** One-line essence for a header or card. */
  tagline: string
  /** Markdown body. */
  body: string
  /** The pieces that live at this layer (for a quick visual list). */
  parts: string[]
  /** The thing to remember. */
  takeaway: string
}

export interface GlossaryEntry {
  term: string
  /** Markdown definition. */
  definition: string
}

/**
 * SPEC §3. Layer 1 is the language (identical everywhere); Layer 2 is the host
 * (where runtimes diverge). The whole product hangs off this distinction.
 */
export const LAYERS: Layer[] = [
  {
    id: 'language',
    badge: 'Layer 1',
    title: 'The language (ECMAScript)',
    tagline: 'Call stack + microtask queue. Identical in every runtime.',
    body:
      'The ECMAScript spec defines exactly two things you can watch run: the ' +
      '**call stack** and the **promise-job (microtask) queue**. Synchronous ' +
      'code runs frame by frame on the stack. A promise reaction — a `.then`, a ' +
      '`.catch`, the continuation after an `await`, a `queueMicrotask` callback ' +
      '— becomes a **microtask**, and a microtask runs **only when the call ' +
      'stack is empty**. When that moment comes, the engine drains the *entire* ' +
      'microtask queue before doing anything else.\n\n' +
      'Crucially, this layer **does not vary by runtime**. `async`/`await` and ' +
      '`.then` ordering is the same in Chrome, Node 22, and a 2015 build of v8. ' +
      'We get it for free because we run your code in a real engine ' +
      '(QuickJS-WASM) — we never hand-simulate promise order.',
    parts: ['Call stack (LIFO)', 'Microtask queue', 'Promise reactions', 'await continuations'],
    takeaway:
      'If a difference is about `.then` vs `await` vs `queueMicrotask` ordering, ' +
      'it is Layer 1 — and it is the same everywhere.',
  },
  {
    id: 'host',
    badge: 'Layer 2',
    title: 'The host (the runtime)',
    tagline: 'The event loop, timers, I/O, rendering, and which APIs exist.',
    body:
      'The language says nothing about `setTimeout`, the DOM, files, sockets, or ' +
      'when the screen paints. All of that belongs to the **host**: the browser ' +
      '(governed by the WHATWG HTML spec) or Node (built on libuv). The host ' +
      'owns the **event loop** that decides which **task** (macrotask) runs ' +
      'next, when microtask checkpoints happen, and — in a browser — when a ' +
      '**render step** occurs.\n\n' +
      '**This is where runtimes diverge.** The browser has a single task queue, ' +
      'a render beat, `requestAnimationFrame`, DOM events, and a 4ms clamp on ' +
      'deeply nested timers. Node has libuv **phases** (timers → pending → poll ' +
      '→ check → close), a separate **nextTick** queue that outranks ' +
      'microtasks, and `setImmediate`. Same engine underneath, different loop on ' +
      'top — so the same program can print in a different order.',
    parts: [
      'Event loop',
      'Task (macrotask) queue',
      'Timers / I/O',
      'Browser: render step, rAF, DOM events',
      'Node: libuv phases, nextTick, setImmediate',
    ],
    takeaway:
      'If a difference is about timers, phases, nextTick, rendering, or which ' +
      'API even exists, it is Layer 2 — and the runtime is what changed.',
  },
]

/** Short glossary (SPEC §3 requested terms). Markdown definitions. */
export const GLOSSARY: GlossaryEntry[] = [
  {
    term: 'Task (macrotask)',
    definition:
      'One unit of work the event loop picks up per turn — a `setTimeout` ' +
      'callback, a DOM event handler, a `setImmediate` (Node). The loop runs ' +
      '**one** task, then drains microtasks, then maybe renders, then takes the ' +
      'next task.',
  },
  {
    term: 'Microtask',
    definition:
      'A promise reaction (`.then` / `.catch` / `.finally`), an `await` ' +
      'continuation, or a `queueMicrotask` callback. The **whole** microtask ' +
      'queue drains before the next task — so microtasks always beat timers.',
  },
  {
    term: 'nextTick (Node)',
    definition:
      '`process.nextTick` callbacks. Node drains this queue **before** ' +
      'microtasks and before advancing the loop, so it outranks promises. A ' +
      'recursive `nextTick` can **starve** every timer and I/O callback.',
  },
  {
    term: 'Phase (Node)',
    definition:
      'A stage of libuv\'s loop: **timers** (expired `setTimeout`/`setInterval`), ' +
      '**pending**, **poll** (I/O), **check** (`setImmediate`), **close**. The ' +
      'loop walks these in a ring; phase order is why `setImmediate` and ' +
      '`setTimeout(0)` race at the top level but not inside I/O.',
  },
  {
    term: 'Render step (Browser)',
    definition:
      'The browser\'s paint beat, run after the microtask checkpoint when it is ' +
      'time to update the screen. `requestAnimationFrame` callbacks run here. ' +
      'Node has no render step.',
  },
  {
    term: 'Microtask checkpoint',
    definition:
      'The moment the engine drains the microtask queue to empty. It happens ' +
      'when the call stack empties — and in the browser / Node ≥11, after ' +
      '**each** task callback (the heart of the S2 difference).',
  },
]

export interface ChangeStorySection {
  heading: string
  /** Markdown body. */
  body: string
}

/**
 * The Node v11 microtask change story — the headline runtime divergence
 * (SPEC §6 S2). Sectioned so a panel can render it progressively.
 */
export const NODE_V11_STORY: { title: string; lead: string; sections: ChangeStorySection[] } = {
  title: 'The Node v11 microtask change',
  lead:
    'One quiet release reordered a lot of code. Here is what changed and why ' +
    'the same snippet prints differently on Node 10 vs Node ≥11.',
  sections: [
    {
      heading: 'Before (Node < 11): drain per phase',
      body:
        'Older Node drained the microtask queue **once per libuv phase**, not ' +
        'after each callback. So if the **timers** phase ran several expired ' +
        'timers, *all* of them fired before any microtask they queued got to ' +
        'run. In S2 that meant `t1 t2 p` — both timers, then the promise.',
    },
    {
      heading: 'After (Node ≥ 11): drain per callback',
      body:
        'Node 11 aligned with the browser: microtasks are drained **after each ' +
        'individual macrotask callback**. Now the promise queued inside timer ' +
        '#1 runs before timer #2 — `t1 p t2`, exactly like Chrome. Browser and ' +
        'Node finally agreed.',
    },
    {
      heading: 'Why it bit people',
      body:
        'Code that *implicitly* relied on the old grouping — assuming a batch of ' +
        'timers would all run before any of their promises — silently reordered ' +
        'on upgrade. No error, no warning: just a different interleaving. It is ' +
        'the textbook case for "the runtime changed underneath identical code", ' +
        'which is exactly what the Node 10 / ≥11 toggle on S2 lets you feel.',
    },
  ],
}

/** Convenience lookups. */
export function getLayer(id: Layer['id']): Layer {
  const found = LAYERS.find((l) => l.id === id)
  if (!found) throw new Error(`Unknown layer: ${id}`)
  return found
}
