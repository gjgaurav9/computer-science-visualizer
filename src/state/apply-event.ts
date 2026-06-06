/**
 * Pure reducer: RuntimeEvent → RuntimeSnapshot.
 *
 * The snapshot is the *visualized* state of the runtime at a point in the
 * event stream. Step-back and timeline scrubbing are implemented by
 * replaying the stream from the start up to a cursor (events are small and
 * capped — SPEC.md §9 — so replay is cheap; checkpoint optimization can come
 * later without changing this contract).
 */

import type { RuntimeEvent } from '@/contract/runtime-events'

export interface StackFrame {
  id: string
  name: string
  line: number
}

export interface WebApiItem {
  id: string
  kind: 'timeout' | 'interval' | 'event' | 'fetch' | 'raf'
  label: string
  line: number
  delayMs?: number
}

export interface QueueItem {
  id: string
  label: string
  fromWebApi?: string
}

export interface ConsoleEntry {
  seq: number
  level: 'log' | 'warn' | 'error'
  args: string[]
  line: number
}

export type NodePhase = 'timers' | 'pending' | 'poll' | 'check' | 'close'
export type LoopPhase = 'check-stack' | 'drain-micro' | 'run-task' | 'idle'

export interface RuntimeSnapshot {
  stack: StackFrame[]
  webApis: WebApiItem[]
  taskQueue: QueueItem[]
  microtaskQueue: QueueItem[]
  nextTickQueue: QueueItem[]
  consoleEntries: ConsoleEntry[]
  /** libuv phase (Node host only). */
  nodePhase: NodePhase | null
  /** Latest loop tick + its human explanation ("why this ran next"). */
  loop: { phase: LoopPhase; why: string } | null
  /** Count of browser render steps so far (drives the render-beat pulse). */
  renderCount: number
  /** True between EVAL_START and EVAL_DONE. */
  running: boolean
  error: { api?: string; message: string; line?: number } | null
  /** Source line to highlight in the editor, if any. */
  currentLine: number | null
}

export const INITIAL_SNAPSHOT: RuntimeSnapshot = {
  stack: [],
  webApis: [],
  taskQueue: [],
  microtaskQueue: [],
  nextTickQueue: [],
  consoleEntries: [],
  nodePhase: null,
  loop: null,
  renderCount: 0,
  running: false,
  error: null,
  currentLine: null,
}

/** Apply one event immutably. Unknown ids are ignored (streams are trusted). */
export function applyEvent(s: RuntimeSnapshot, e: RuntimeEvent): RuntimeSnapshot {
  switch (e.t) {
    case 'EVAL_START':
      return { ...INITIAL_SNAPSHOT, running: true }
    case 'EVAL_DONE':
      return { ...s, running: false }
    case 'STACK_PUSH':
      return { ...s, stack: [...s.stack, { id: e.id, name: e.name, line: e.line }], currentLine: e.line }
    case 'STACK_POP': {
      const stack = s.stack.filter((f) => f.id !== e.id)
      const top = stack[stack.length - 1]
      return { ...s, stack, currentLine: top ? top.line : null }
    }
    case 'WEBAPI_ADD':
      return {
        ...s,
        webApis: [...s.webApis, { id: e.id, kind: e.kind, label: e.label, line: e.line, delayMs: e.delayMs }],
      }
    case 'WEBAPI_DONE':
      return { ...s, webApis: s.webApis.filter((w) => w.id !== e.id) }
    case 'TASK_ENQUEUE':
      return { ...s, taskQueue: [...s.taskQueue, { id: e.id, label: e.label, fromWebApi: e.fromWebApi }] }
    case 'TASK_DEQUEUE':
      return { ...s, taskQueue: s.taskQueue.filter((q) => q.id !== e.id) }
    case 'MICROTASK_ENQUEUE':
      return { ...s, microtaskQueue: [...s.microtaskQueue, { id: e.id, label: e.label }] }
    case 'MICROTASK_DEQUEUE':
      return { ...s, microtaskQueue: s.microtaskQueue.filter((q) => q.id !== e.id) }
    case 'NEXTTICK_ENQUEUE':
      return { ...s, nextTickQueue: [...s.nextTickQueue, { id: e.id, label: e.label }] }
    case 'NEXTTICK_DEQUEUE':
      return { ...s, nextTickQueue: s.nextTickQueue.filter((q) => q.id !== e.id) }
    case 'PHASE_ENTER':
      return { ...s, nodePhase: e.phase }
    case 'RENDER_STEP':
      return { ...s, renderCount: s.renderCount + 1 }
    case 'LOOP_TICK':
      return { ...s, loop: { phase: e.phase, why: e.why } }
    case 'CONSOLE':
      return {
        ...s,
        consoleEntries: [...s.consoleEntries, { seq: e.seq, level: e.level, args: e.args, line: e.line }],
        currentLine: e.line,
      }
    case 'RUNTIME_ERROR':
      return {
        ...s,
        error: { api: e.api, message: e.message, line: e.line },
        currentLine: e.line ?? s.currentLine,
      }
  }
}

/** Replay a prefix of the stream — the engine of step-back and scrubbing. */
export function replay(events: RuntimeEvent[], upTo: number): RuntimeSnapshot {
  let snapshot = INITIAL_SNAPSHOT
  const end = Math.min(upTo, events.length)
  for (let i = 0; i < end; i++) snapshot = applyEvent(snapshot, events[i])
  return snapshot
}
