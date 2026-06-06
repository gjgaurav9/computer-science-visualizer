/**
 * Region — consistent chrome for every runtime area (call stack, queues, web
 * APIs, console). Provides the titled, lane-tinted card with a designed empty
 * state and an aria-labelled region landmark. Content (the animated tokens)
 * is supplied by callers.
 */

import { cn } from '@/lib/utils'
import { LANE, type Lane } from './colors'

export interface RegionProps {
  title: string
  /** Lane drives the accent surface; defaults to neutral. */
  lane?: Lane
  /** Count badge shown next to the title. */
  count?: number
  /** Shown (muted) when there are no items. */
  emptyHint?: string
  /** True when the region currently holds nothing — drives the empty state. */
  isEmpty: boolean
  /** Optional element rendered at the right of the header (legend dot, etc.). */
  headerAccessory?: React.ReactNode
  className?: string
  bodyClassName?: string
  children: React.ReactNode
}

export function Region({
  title,
  lane = 'neutral',
  count,
  emptyHint = 'empty',
  isEmpty,
  headerAccessory,
  className,
  bodyClassName,
  children,
}: RegionProps) {
  const style = LANE[lane]
  return (
    <section
      aria-label={title}
      className={cn('flex flex-col rounded-lg border bg-card/60 p-2', style.surface, className)}
    >
      <header className="mb-1.5 flex items-center justify-between px-0.5">
        <div className="flex items-center gap-1.5">
          <span className={cn('inline-block size-2 rounded-full', style.swatch)} aria-hidden="true" />
          <h3 className="text-[0.7rem] font-semibold uppercase tracking-wide text-muted-foreground">
            {title}
          </h3>
          {count !== undefined && count > 0 && (
            <span className="rounded-full bg-muted px-1.5 text-[0.65rem] font-medium tabular-nums text-muted-foreground">
              {count}
            </span>
          )}
        </div>
        {headerAccessory}
      </header>
      <div className={cn('flex min-h-14 flex-1 flex-col gap-1', bodyClassName)}>
        {isEmpty ? (
          <div className="flex flex-1 items-center justify-center rounded-md border border-dashed border-border/60 py-3">
            <span className="text-[0.7rem] text-muted-foreground/50">{emptyHint}</span>
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  )
}
