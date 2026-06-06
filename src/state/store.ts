/**
 * Zustand store — playback over a RuntimeEvent stream.
 *
 * Phase 0: fed by mock streams (src/contract/mock-stream.ts).
 * Phase 2: fed live by the engine worker (`WorkerMsg{type:'events'}` batches
 * append; the cursor follows the head during auto playback).
 */

import { create } from 'zustand'
import type { RuntimeEvent } from '@/contract/runtime-events'
import { INITIAL_SNAPSHOT, replay, type RuntimeSnapshot } from './apply-event'

interface VizStore {
  /** Full event stream received so far. */
  events: RuntimeEvent[]
  /** Number of events applied; snapshot === replay(events, cursor). */
  cursor: number
  snapshot: RuntimeSnapshot

  /** Replace the stream (e.g. scenario selected); cursor resets to 0. */
  loadEvents: (events: RuntimeEvent[]) => void
  /** Append a live batch from the worker (does not move the cursor). */
  appendBatch: (batch: RuntimeEvent[]) => void
  /** Jump to an absolute position in the stream (timeline scrubber). */
  seek: (cursor: number) => void
  stepForward: () => void
  stepBack: () => void
  /** Apply everything received so far (follow the live head). */
  toEnd: () => void
  reset: () => void
}

export const useVizStore = create<VizStore>()((set, get) => ({
  events: [],
  cursor: 0,
  snapshot: INITIAL_SNAPSHOT,

  loadEvents: (events) => set({ events, cursor: 0, snapshot: INITIAL_SNAPSHOT }),

  appendBatch: (batch) => set((s) => ({ events: [...s.events, ...batch] })),

  seek: (cursor) => {
    const { events } = get()
    const clamped = Math.max(0, Math.min(cursor, events.length))
    set({ cursor: clamped, snapshot: replay(events, clamped) })
  },

  stepForward: () => get().seek(get().cursor + 1),
  stepBack: () => get().seek(get().cursor - 1),
  toEnd: () => get().seek(get().events.length),

  reset: () => set({ events: [], cursor: 0, snapshot: INITIAL_SNAPSHOT }),
}))
