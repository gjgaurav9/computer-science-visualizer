/**
 * ColorLegend — tiny key explaining the four runtime lanes. Host-aware: hides
 * nextTick for the browser. Reused at the top of a RuntimeView.
 */

import { cn } from '@/lib/utils'
import { LANE, type Lane } from './colors'

export function ColorLegend({ host, className }: { host: 'browser' | 'node'; className?: string }) {
  const lanes: Lane[] = host === 'node'
    ? ['macrotask', 'microtask', 'nextTick', 'webapi']
    : ['macrotask', 'microtask', 'webapi']
  return (
    <ul className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', className)} aria-label="Lane color key">
      {lanes.map((lane) => (
        <li key={lane} className="flex items-center gap-1.5">
          <span className={cn('inline-block size-2.5 rounded-full', LANE[lane].swatch)} aria-hidden="true" />
          <span className="text-[0.65rem] text-muted-foreground">{LANE[lane].label}</span>
        </li>
      ))}
    </ul>
  )
}
