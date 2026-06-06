/**
 * PhaseRing — the libuv phase cycle for the Node host (SPEC.md §7).
 *
 * The five phases (timers → pending → poll → check → close) are laid out
 * evenly around a circle. The active phase (snapshot.nodePhase) is highlighted
 * and an animated marker (a glowing dot, shared layoutId) slides around the
 * ring as the phase changes — so the cyclical, ordered nature of the loop is
 * visible, not just a label. Under reduced motion the marker cross-fades.
 *
 * Pure SVG + a couple of absolutely-positioned labels; no layout jank.
 */

import { motion, useReducedMotion } from 'motion/react'
import { cn } from '@/lib/utils'
import type { NodePhase } from '@/state/apply-event'

const PHASES: NodePhase[] = ['timers', 'pending', 'poll', 'check', 'close']

const PHASE_HINT: Record<NodePhase, string> = {
  timers: 'setTimeout / setInterval callbacks',
  pending: 'deferred I/O callbacks',
  poll: 'retrieve new I/O; execute I/O callbacks',
  check: 'setImmediate callbacks',
  close: "close handlers (e.g. socket 'close')",
}

const SIZE = 200
const C = SIZE / 2
const R = 74

/** Position of phase i on the ring; start at top, go clockwise. */
function pointFor(i: number, radius = R) {
  const angle = (i / PHASES.length) * 2 * Math.PI - Math.PI / 2
  return { x: C + radius * Math.cos(angle), y: C + radius * Math.sin(angle) }
}

export function PhaseRing({
  nodePhase,
  className,
}: {
  nodePhase: NodePhase | null
  className?: string
}) {
  const reduce = useReducedMotion()
  const activeIndex = nodePhase ? PHASES.indexOf(nodePhase) : -1
  const marker = activeIndex >= 0 ? pointFor(activeIndex) : null

  return (
    <div className={cn('flex flex-col items-center gap-2', className)} aria-label="libuv phase ring">
      <div className="relative" style={{ width: SIZE, height: SIZE }}>
        <svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="text-muted-foreground/30"
          aria-hidden="true"
        >
          {/* The cycle ring. */}
          <circle cx={C} cy={C} r={R} fill="none" stroke="currentColor" strokeWidth={1.5} strokeDasharray="2 4" />
          {/* Directional arc hint between nodes (clockwise). */}
          {PHASES.map((_, i) => {
            const p = pointFor(i)
            const active = i === activeIndex
            return (
              <circle
                key={i}
                cx={p.x}
                cy={p.y}
                r={active ? 9 : 6}
                className={cn(
                  'transition-all',
                  active ? 'fill-emerald-500 dark:fill-emerald-400' : 'fill-muted-foreground/40',
                )}
              />
            )
          })}
          {/* Animated marker that travels around the ring. */}
          {marker && (
            <motion.circle
              layoutId={reduce ? undefined : 'phase-marker'}
              r={13}
              cx={marker.x}
              cy={marker.y}
              animate={reduce ? { cx: marker.x, cy: marker.y, opacity: [0.4, 1] } : { cx: marker.x, cy: marker.y }}
              transition={reduce ? { duration: 0.2 } : { type: 'spring', stiffness: 260, damping: 26 }}
              className="fill-emerald-400/30 stroke-emerald-500 dark:stroke-emerald-400"
              strokeWidth={2}
            />
          )}
        </svg>

        {/* Center caption — the active phase + its plain-English job. */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-10 text-center">
          <span className="text-[0.6rem] font-semibold uppercase tracking-wide text-muted-foreground">
            libuv phase
          </span>
          <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
            {nodePhase ?? '—'}
          </span>
          {nodePhase && (
            <span className="mt-0.5 text-[0.6rem] leading-tight text-muted-foreground">
              {PHASE_HINT[nodePhase]}
            </span>
          )}
        </div>

        {/* Phase labels around the ring. */}
        {PHASES.map((phase, i) => {
          const p = pointFor(i, R + 22)
          const active = i === activeIndex
          return (
            <span
              key={phase}
              data-phase={phase}
              data-active={active}
              className={cn(
                'absolute -translate-x-1/2 -translate-y-1/2 text-[0.6rem] font-medium transition-colors',
                active ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground',
              )}
              style={{ left: p.x, top: p.y }}
            >
              {phase}
            </span>
          )
        })}
      </div>
    </div>
  )
}
