/**
 * Playback transport (SPEC §7): run/pause/resume · step · step-back · reset ·
 * speed selector (0.5×–4×) · timeline scrubber, with full keyboard support.
 *
 * Reads playback state from `useVizStore` (the playback engine — not modified
 * here) and play/pause from `useAutoPlay`. Speed is owned by the session
 * store. Buttons disable at the stream boundaries (step-back at cursor 0,
 * step-forward at the end).
 *
 * Keyboard (active whenever the toolbar or its scrubber has focus, and
 * globally via the container's onKeyDown):
 *   Space        run / pause
 *   ← / →        step back / step forward
 *   Home / End   jump to start / end
 * Buttons expose aria-labels and visible focus rings (inherited from Button).
 */

import { useCallback } from 'react'
import {
  Play,
  Pause,
  StepForward,
  StepBack,
  ChevronFirst,
  ChevronLast,
  RotateCcw,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useVizStore } from '@/state/store'
import { useSessionStore, type Speed } from './session-store'
import { useAutoPlay, type AutoPlay } from './useAutoPlay'

const SPEEDS: Speed[] = [0.5, 1, 2, 4]

export interface PlaybackControlsProps {
  /** Inject a driver (e.g. a real-engine one in Phase 2); defaults to auto-play. */
  autoPlay?: AutoPlay
  className?: string
  onReset?: () => void
}

export function PlaybackControls({ autoPlay, className, onReset }: PlaybackControlsProps) {
  const speed = useSessionStore((s) => s.speed)
  const setSpeed = useSessionStore((s) => s.setSpeed)

  // Use the injected driver if given, otherwise own one.
  const owned = useAutoPlay(speed)
  const driver = autoPlay ?? owned

  const cursor = useVizStore((s) => s.cursor)
  const total = useVizStore((s) => s.events.length)
  const seek = useVizStore((s) => s.seek)
  const stepForward = useVizStore((s) => s.stepForward)
  const stepBack = useVizStore((s) => s.stepBack)

  const atStart = cursor === 0
  const atEnd = cursor >= total
  const noStream = total === 0

  const doStepForward = useCallback(() => {
    driver.pause()
    stepForward()
  }, [driver, stepForward])

  const doStepBack = useCallback(() => {
    driver.pause()
    stepBack()
  }, [driver, stepBack])

  const doReset = useCallback(() => {
    driver.pause()
    seek(0)
    onReset?.()
  }, [driver, seek, onReset])

  const onKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      // Don't hijack typing inside form fields.
      const tag = (e.target as HTMLElement).tagName
      if (tag === 'INPUT' && (e.target as HTMLInputElement).type !== 'range') return
      if (tag === 'TEXTAREA') return

      switch (e.key) {
        case ' ':
        case 'Spacebar':
          e.preventDefault()
          if (!noStream) driver.toggle()
          break
        case 'ArrowRight':
          e.preventDefault()
          if (!atEnd) doStepForward()
          break
        case 'ArrowLeft':
          e.preventDefault()
          if (!atStart) doStepBack()
          break
        case 'Home':
          e.preventDefault()
          doReset()
          break
        case 'End':
          e.preventDefault()
          driver.pause()
          seek(total)
          break
        default:
          break
      }
    },
    [driver, atStart, atEnd, noStream, doStepForward, doStepBack, doReset, seek, total],
  )

  return (
    <div
      className={cn('flex flex-wrap items-center gap-2', className)}
      role="group"
      aria-label="Playback controls"
      onKeyDown={onKeyDown}
    >
      <Button
        size="icon-sm"
        variant="outline"
        onClick={doReset}
        disabled={noStream || atStart}
        aria-label="Reset to start"
        title="Reset (Home)"
      >
        <ChevronFirst />
      </Button>

      <Button
        size="icon-sm"
        variant="outline"
        onClick={doStepBack}
        disabled={noStream || atStart}
        aria-label="Step back"
        title="Step back (←)"
      >
        <StepBack />
      </Button>

      <Button
        size="sm"
        onClick={() => driver.toggle()}
        disabled={noStream}
        aria-label={driver.playing ? 'Pause' : 'Run'}
        aria-pressed={driver.playing}
        title={driver.playing ? 'Pause (Space)' : 'Run (Space)'}
      >
        {driver.playing ? <Pause /> : <Play />}
        {driver.playing ? 'Pause' : atEnd && !noStream ? 'Replay' : 'Run'}
      </Button>

      <Button
        size="icon-sm"
        variant="outline"
        onClick={doStepForward}
        disabled={noStream || atEnd}
        aria-label="Step forward"
        title="Step forward (→)"
      >
        <StepForward />
      </Button>

      <Button
        size="icon-sm"
        variant="outline"
        onClick={() => {
          driver.pause()
          seek(total)
        }}
        disabled={noStream || atEnd}
        aria-label="Jump to end"
        title="Jump to end (End)"
      >
        <ChevronLast />
      </Button>

      <Button
        size="icon-sm"
        variant="ghost"
        onClick={doReset}
        disabled={noStream}
        aria-label="Reset"
        title="Reset"
      >
        <RotateCcw />
      </Button>

      {/* Speed selector — segmented control. */}
      <div
        className="ml-1 flex items-center gap-0.5 rounded-lg border border-border bg-background p-0.5"
        role="radiogroup"
        aria-label="Playback speed"
      >
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            role="radio"
            aria-checked={speed === s}
            onClick={() => setSpeed(s)}
            className={cn(
              'rounded-md px-2 py-0.5 text-xs font-medium tabular-nums transition-colors outline-none',
              'focus-visible:ring-2 focus-visible:ring-ring/50',
              speed === s
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            {s}×
          </button>
        ))}
      </div>

      {/* Timeline scrubber. */}
      <div className="flex min-w-40 flex-1 items-center gap-2">
        <input
          type="range"
          min={0}
          max={Math.max(total, 0)}
          value={cursor}
          disabled={noStream}
          onChange={(e) => {
            driver.pause()
            seek(Number(e.target.value))
          }}
          className={cn(
            'h-1.5 flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-primary',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
            'disabled:cursor-not-allowed disabled:opacity-50',
          )}
          aria-label="Timeline scrubber"
          aria-valuemin={0}
          aria-valuemax={total}
          aria-valuenow={cursor}
        />
        <span className="w-14 text-right font-mono text-xs tabular-nums text-muted-foreground">
          {cursor}/{total}
        </span>
      </div>
    </div>
  )
}

export default PlaybackControls
