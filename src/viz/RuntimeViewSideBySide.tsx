/**
 * RuntimeViewSideBySide — two RuntimeViews (browser | node, or any two hosts)
 * for visual comparison. Purely presentational: it takes two snapshots + two
 * host descriptors and renders them in parallel columns.
 *
 * The actual stream-diff lives in Phase 2; this component just ACCEPTS an
 * optional `divergenceSeq` and, when provided, renders a "⚡ behavior differs
 * here" pin between the columns so the integration layer can drop it in.
 *
 * Each column keeps its own LayoutGroup (RuntimeView default), so tokens animate
 * within a column but never try to fly across the divide.
 */

import { Zap } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { RuntimeSnapshot } from '@/state/apply-event'
import { RuntimeView, type HostInfo } from './RuntimeView'

export interface SideBySideColumn {
  snapshot: RuntimeSnapshot
  host: HostInfo
  title?: string
}

export interface RuntimeViewSideBySideProps {
  left: SideBySideColumn
  right: SideBySideColumn
  /** Phase-2 stream-diff result: the seq where the two streams first differ. */
  divergenceSeq?: number
  /** Optional one-line reason shown on the divergence pin. */
  divergenceReason?: string
  className?: string
}

export function RuntimeViewSideBySide({
  left,
  right,
  divergenceSeq,
  divergenceReason,
  className,
}: RuntimeViewSideBySideProps) {
  return (
    <div className={cn('relative', className)}>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-xl border bg-card/30 p-3">
          <RuntimeView
            snapshot={left.snapshot}
            host={left.host}
            title={left.title ?? (left.host.host === 'node' ? 'Node.js' : 'Browser')}
          />
        </div>
        <div className="rounded-xl border bg-card/30 p-3">
          <RuntimeView
            snapshot={right.snapshot}
            host={right.host}
            title={right.title ?? (right.host.host === 'node' ? 'Node.js' : 'Browser')}
          />
        </div>
      </div>

      {divergenceSeq !== undefined && (
        <div
          role="note"
          aria-label={`Behavior diverges at event ${divergenceSeq}`}
          data-divergence-seq={divergenceSeq}
          className="pointer-events-none absolute left-1/2 top-2 z-10 hidden -translate-x-1/2 lg:block"
        >
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-amber-400 bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900 shadow-md dark:border-amber-600 dark:bg-amber-900/90 dark:text-amber-100">
            <Zap className="size-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />
            behavior differs here
            <span className="font-mono opacity-70">#{divergenceSeq}</span>
          </div>
          {divergenceReason && (
            <p className="mt-1 max-w-xs text-center text-[0.65rem] text-amber-800 dark:text-amber-200/90">
              {divergenceReason}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
