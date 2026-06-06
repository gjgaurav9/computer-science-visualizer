/**
 * Auto-play driver (SPEC §7 playback).
 *
 * Phase-1 playback over a *complete* event stream (mock fixtures or, in
 * Phase 2, the worker's finished/streamed stream): a timer advances the
 * `useVizStore` cursor one event at a time, scaled by `speed`, pausing
 * automatically at the end.
 *
 * Designed to be swapped: in Phase 2 live engine stepping replaces the timer
 * (the worker emits one event per `ControlMsg{type:'step'}`), but the public
 * shape here — `{ playing, play, pause, toggle }` — stays the same so callers
 * (PlaybackControls) don't change. Whoever wires the real engine can implement
 * the same interface backed by `postMessage` instead of `setInterval`.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useVizStore } from '@/state/store'

/** Base milliseconds per event at 1×. Speed divides this (4× ⇒ 50ms). */
export const BASE_STEP_MS = 600

export interface AutoPlay {
  playing: boolean
  play: () => void
  pause: () => void
  toggle: () => void
}

export function useAutoPlay(speed: number): AutoPlay {
  const [playing, setPlaying] = useState(false)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  const pause = useCallback(() => {
    clear()
    setPlaying(false)
  }, [clear])

  const play = useCallback(() => {
    const { cursor, events } = useVizStore.getState()
    if (events.length === 0) return
    // If we're already at the end, restart from the top (replay).
    if (cursor >= events.length) {
      useVizStore.getState().seek(0)
    }
    setPlaying(true)
  }, [])

  const toggle = useCallback(() => {
    if (playing) pause()
    else play()
  }, [playing, pause, play])

  // The interval lives only while `playing`; re-created when speed changes.
  useEffect(() => {
    if (!playing) {
      clear()
      return
    }
    const intervalMs = Math.max(40, BASE_STEP_MS / (speed || 1))
    timerRef.current = setInterval(() => {
      const { cursor, events, stepForward } = useVizStore.getState()
      if (cursor >= events.length) {
        pause()
        return
      }
      stepForward()
    }, intervalMs)
    return clear
  }, [playing, speed, clear, pause])

  // Stop on unmount.
  useEffect(() => clear, [clear])

  return { playing, play, pause, toggle }
}
