/**
 * BrowserBeats — the two browser-host rhythm cues (SPEC.md §7):
 *
 *  • MicrotaskCheckpoint — a beat that lights up whenever the loop is in the
 *    'drain-micro' phase, reinforcing "after every task, the microtask queue is
 *    fully drained before anything else".
 *  • RenderBeat — a DISTINCT pulse fired each time the browser paints. We can't
 *    see RENDER_STEP directly (it's not in the snapshot), but the reducer counts
 *    them as `renderCount`; a change in that count triggers the pulse.
 *
 * Both honor reduced-motion (no scale animation; just a static lit state).
 */

import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ListChecks, Monitor } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { RuntimeSnapshot } from '@/state/apply-event'
import { LANE } from './colors'

export function MicrotaskCheckpoint({ snapshot }: { snapshot: RuntimeSnapshot }) {
  const reduce = useReducedMotion()
  const active = snapshot.loop?.phase === 'drain-micro'
  const style = LANE.microtask
  return (
    <div
      role="status"
      aria-label={`Microtask checkpoint ${active ? 'active' : 'idle'}`}
      className={cn(
        'flex items-center gap-2 rounded-md border px-2.5 py-1.5 transition-colors',
        active ? style.surface : 'border-border bg-muted/20',
      )}
    >
      <motion.span
        key={active ? 'on' : 'off'}
        animate={active && !reduce ? { scale: [1, 1.25, 1] } : { scale: 1 }}
        transition={{ duration: 0.4 }}
        className={cn(
          'flex size-5 items-center justify-center rounded-full',
          active ? style.swatch : 'bg-muted-foreground/30',
        )}
      >
        <ListChecks className="size-3 text-white" aria-hidden="true" />
      </motion.span>
      <div className="leading-tight">
        <div className={cn('text-[0.65rem] font-semibold uppercase tracking-wide', active ? style.text : 'text-muted-foreground')}>
          Microtask checkpoint
        </div>
        <div className="text-[0.6rem] text-muted-foreground">
          {active ? 'draining all microtasks' : 'between tasks'}
        </div>
      </div>
    </div>
  )
}

export function RenderBeat({ snapshot }: { snapshot: RuntimeSnapshot }) {
  const reduce = useReducedMotion()
  const [pulse, setPulse] = useState(0)
  const prev = useRef(snapshot.renderCount)

  // Fire a one-shot pulse whenever the paint count advances.
  useEffect(() => {
    if (snapshot.renderCount > prev.current) setPulse((p) => p + 1)
    prev.current = snapshot.renderCount
  }, [snapshot.renderCount])

  return (
    <div
      role="status"
      aria-label={`Render step, ${snapshot.renderCount} paints`}
      className="flex items-center gap-2 rounded-md border border-fuchsia-300/70 bg-fuchsia-50/40 px-2.5 py-1.5 dark:border-fuchsia-700/50 dark:bg-fuchsia-950/30"
    >
      <motion.span
        key={pulse}
        initial={reduce ? false : { scale: 1 }}
        animate={reduce ? { opacity: [0.6, 1] } : { scale: [1, 1.5, 1], boxShadow: ['0 0 0 0 rgba(217,70,239,0.5)', '0 0 0 8px rgba(217,70,239,0)', '0 0 0 0 rgba(217,70,239,0)'] }}
        transition={{ duration: 0.5 }}
        className="flex size-5 items-center justify-center rounded-full bg-fuchsia-500 dark:bg-fuchsia-400"
      >
        <Monitor className="size-3 text-white" aria-hidden="true" />
      </motion.span>
      <div className="leading-tight">
        <div className="text-[0.65rem] font-semibold uppercase tracking-wide text-fuchsia-700 dark:text-fuchsia-300">
          Render step
        </div>
        <div className="text-[0.6rem] tabular-nums text-muted-foreground">
          {snapshot.renderCount} paint{snapshot.renderCount === 1 ? '' : 's'}
        </div>
      </div>
    </div>
  )
}
