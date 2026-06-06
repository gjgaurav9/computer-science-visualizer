/**
 * Token — the single animated unit that travels Web API → task queue → call
 * stack (the "aha", SPEC.md §7).
 *
 * The contract guarantees a stable `id` along the WEBAPI_ADD → TASK_ENQUEUE
 * (via `fromWebApi`) → TASK_DEQUEUE → STACK_PUSH chain. We hand Motion that id
 * as `layoutId`, so when the same id unmounts in one region and mounts in
 * another within the shared LayoutGroup, Motion animates the element FLIP-style
 * from its old box to its new one — making it read as one object moving rather
 * than two separate things appearing/disappearing.
 *
 * Reduced motion: when the user prefers reduced motion we drop the `layoutId`
 * (so no positional tween fires) and cross-fade instead.
 */

import { motion, useReducedMotion } from 'motion/react'
import { cn } from '@/lib/utils'
import { LANE, type Lane } from './colors'

export interface TokenProps {
  /** Contract id — also the Motion layoutId for cross-region travel. */
  id: string
  lane: Lane
  label: string
  /** Optional leading icon (Web-API kind, etc.). */
  icon?: React.ReactNode
  /** Optional trailing meta (e.g. delay badge). */
  meta?: React.ReactNode
  className?: string
  /** Forwarded for aria / testing. */
  title?: string
}

const SPRING = { type: 'spring', stiffness: 520, damping: 38, mass: 0.7 } as const

export function Token({ id, lane, label, icon, meta, className, title }: TokenProps) {
  const reduce = useReducedMotion()
  const style = LANE[lane]

  return (
    <motion.div
      // Sharing this id across regions is what produces the travel animation.
      // Dropped under reduced-motion so only opacity (cross-fade) animates.
      layoutId={reduce ? undefined : `token-${id}`}
      layout={!reduce}
      data-token-id={id}
      data-lane={lane}
      title={title ?? label}
      initial={{ opacity: 0, scale: reduce ? 1 : 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: reduce ? 1 : 0.85 }}
      transition={reduce ? { duration: 0.18 } : SPRING}
      className={cn(
        'flex items-center gap-1.5 rounded-md border px-2 py-1 font-mono text-xs shadow-sm',
        style.chip,
        className,
      )}
    >
      {icon && <span className="shrink-0 [&>svg]:size-3.5">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {meta && <span className="shrink-0">{meta}</span>}
    </motion.div>
  )
}
