/**
 * Web Worker wrapper (SPEC §4, §8 item 7) — Agent A.
 *
 * Thin layer over the worker-free core (`runProgram`). It implements the frozen
 * ControlMsg/WorkerMsg protocol so the UI can drive playback off the main
 * thread. Intended to be instantiated as:
 *
 *   new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
 *
 * Design: the core computes the COMPLETE event stream eagerly (it runs on a
 * virtual clock, so this is milliseconds even for setTimeout(…,5000)). The
 * worker then *plays back* that precomputed stream, honouring run/step/pause/
 * resume/reset. This keeps the core simple and gives exact, deterministic
 * stepping and step-back-friendly buffering for the UI.
 *
 * `simulate-event` re-runs the program with the requested demo-button listener
 * fired after the initial run settles (the core's `simulateEvents` option),
 * then replays from the start — the UI shows the click producing new work.
 *
 * NOTE: this file is browser/worker-only (references `self`/`postMessage`). It
 * is intentionally excluded from the Node test build. The core stays
 * worker-free and is what the tests import.
 */

import type { ControlMsg, RuntimeEvent, WorkerMsg } from '@/contract/runtime-events'
import { runProgram, type RunOptions } from './driver'

interface RunState {
  code: string
  opts: RunOptions
  events: RuntimeEvent[]
  cursor: number
  mode: 'auto' | 'step'
  speed: number
  paused: boolean
  /** demo-button listener ids fired so far (accumulated across simulate-event). */
  firedEvents: string[]
  timer: ReturnType<typeof setTimeout> | null
}

/**
 * Minimal worker-global shape (the project's tsconfig uses the DOM lib, not the
 * WebWorker lib, so `DedicatedWorkerGlobalScope` isn't in scope here). This
 * captures exactly what we use; the runtime object is the real worker global.
 */
interface WorkerGlobal {
  postMessage(msg: WorkerMsg): void
  onmessage: ((e: MessageEvent<ControlMsg>) => void) | null
}

const ctx = self as unknown as WorkerGlobal
let state: RunState | null = null

function post(msg: WorkerMsg): void {
  ctx.postMessage(msg)
}

/** Compute the full stream for the current code/opts (+ any fired events). */
async function compute(s: RunState): Promise<void> {
  s.events = await runProgram(s.code, { ...s.opts, simulateEvents: s.firedEvents })
  s.cursor = 0
}

/** Delay between auto-mode batches, scaled by speed (0.5–4x). */
function batchDelay(speed: number): number {
  return Math.max(8, 120 / Math.max(0.1, speed))
}

function clearTimer(s: RunState): void {
  if (s.timer != null) {
    clearTimeout(s.timer)
    s.timer = null
  }
}

/** Emit the next single event; returns false when the stream is exhausted. */
function emitOne(s: RunState): boolean {
  if (s.cursor >= s.events.length) return false
  post({ type: 'events', batch: [s.events[s.cursor]] })
  s.cursor += 1
  return true
}

/** Auto playback: drip events on a timer until done or paused. */
function tick(s: RunState): void {
  if (s.paused || s.mode !== 'auto') return
  if (!emitOne(s)) {
    post({ type: 'finished' })
    return
  }
  s.timer = setTimeout(() => tick(s), batchDelay(s.speed))
}

async function handleRun(msg: Extract<ControlMsg, { type: 'run' }>): Promise<void> {
  if (state) clearTimer(state)
  state = {
    code: msg.code,
    opts: {
      host: msg.host,
      nodeVersion: msg.nodeVersion,
    },
    events: [],
    cursor: 0,
    mode: msg.mode,
    speed: msg.speed,
    paused: false,
    firedEvents: [],
    timer: null,
  }
  await compute(state)
  if (state.mode === 'step') {
    post({ type: 'awaiting-step' })
  } else {
    tick(state)
  }
}

function handleStep(): void {
  if (!state) return
  if (!emitOne(state)) {
    post({ type: 'finished' })
    return
  }
  post({ type: 'awaiting-step' })
}

function handlePause(): void {
  if (!state) return
  state.paused = true
  clearTimer(state)
}

function handleResume(): void {
  if (!state || !state.paused) return
  state.paused = false
  if (state.mode === 'auto') tick(state)
}

function handleReset(): void {
  if (!state) return
  clearTimer(state)
  state = null
}

async function handleSimulateEvent(
  msg: Extract<ControlMsg, { type: 'simulate-event' }>,
): Promise<void> {
  if (!state) return
  clearTimer(state)
  state.firedEvents.push(msg.id)
  await compute(state)
  if (state.mode === 'step') post({ type: 'awaiting-step' })
  else tick(state)
}

ctx.onmessage = (e: MessageEvent<ControlMsg>) => {
  const msg = e.data
  switch (msg.type) {
    case 'run':
      void handleRun(msg)
      break
    case 'step':
      handleStep()
      break
    case 'pause':
      handlePause()
      break
    case 'resume':
      handleResume()
      break
    case 'reset':
      handleReset()
      break
    case 'simulate-event':
      void handleSimulateEvent(msg)
      break
  }
}
