/**
 * EventLoopIndicator — the teaching voice (SPEC.md §7). Shows the current loop
 * phase (snapshot.loop.phase) and, prominently, the live `why` caption
 * ("stack empty → draining microtasks"). This is the one component a learner's
 * eyes should keep returning to, so it's large, high-contrast, and animates the
 * caption on change.
 */

import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { CircleDot, Layers, ListChecks, PlayCircle, PauseCircle } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { LoopPhase, RuntimeSnapshot } from '@/state/apply-event'
import { type Lane, LANE } from './colors'

const PHASE_META: Record<LoopPhase, { label: string; lane: Lane; Icon: typeof CircleDot }> = {
  'check-stack': { label: 'Checking stack', lane: 'stack', Icon: Layers },
  'drain-micro': { label: 'Draining microtasks', lane: 'microtask', Icon: ListChecks },
  'run-task': { label: 'Running task', lane: 'macrotask', Icon: PlayCircle },
  idle: { label: 'Idle', lane: 'neutral', Icon: PauseCircle },
}

export function EventLoopIndicator({
  snapshot,
  className,
}: {
  snapshot: RuntimeSnapshot
  className?: string
}) {
  const reduce = useReducedMotion()
  const loop = snapshot.loop
  const meta = loop ? PHASE_META[loop.phase] : null
  const style = meta ? LANE[meta.lane] : LANE.neutral
  const Icon = meta?.Icon ?? CircleDot

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Event loop status"
      className={cn(
        'flex items-center gap-3 rounded-lg border bg-card/80 px-3 py-2',
        style.surface,
        className,
      )}
    >
      <motion.div
        // Gentle pulse each time the phase changes, signalling "the loop ticked".
        key={loop ? `${loop.phase}-${loop.why}` : 'idle'}
        initial={reduce ? false : { scale: 0.8 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 600, damping: 20 }}
        className={cn(
          'flex size-9 shrink-0 items-center justify-center rounded-full ring-2',
          style.swatch,
          style.ring,
        )}
      >
        <Icon className="size-5 text-white drop-shadow" aria-hidden="true" />
      </motion.div>

      <div className="min-w-0 flex-1">
        <div className={cn('text-[0.65rem] font-semibold uppercase tracking-wide', style.text)}>
          Event loop · {meta?.label ?? 'waiting'}
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={loop?.why ?? 'start'}
            initial={{ opacity: 0, y: reduce ? 0 : 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: reduce ? 0 : -4 }}
            transition={{ duration: 0.18 }}
            className="truncate text-sm font-medium text-foreground"
            title={loop?.why}
          >
            {loop?.why ?? 'Press play or step to begin.'}
          </motion.p>
        </AnimatePresence>
      </div>
    </div>
  )
}
