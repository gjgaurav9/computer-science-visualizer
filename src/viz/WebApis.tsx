/**
 * WebApis — in-flight host work (timers, listeners, fetch, rAF). Each item
 * shows its kind icon and, when present, a delay badge. The token id here is
 * the SAME id the contract reuses when the work completes and a task is
 * enqueued (TASK_ENQUEUE.fromWebApi), so the chip can visually fly into the
 * task queue.
 */

import { AnimatePresence } from 'motion/react'
import type { RuntimeSnapshot } from '@/state/apply-event'
import { Region } from './Region'
import { Token } from './Token'
import { WebApiKindIcon, webApiKindLabel } from './icons'

export function WebApis({ snapshot }: { snapshot: RuntimeSnapshot }) {
  const items = snapshot.webApis
  return (
    <Region
      title="Web APIs"
      lane="webapi"
      count={items.length}
      isEmpty={items.length === 0}
      emptyHint="no in-flight host work"
    >
      <AnimatePresence initial={false} mode="popLayout">
        {items.map((w) => (
          <Token
            key={w.id}
            id={w.id}
            lane="webapi"
            label={w.label}
            title={`${webApiKindLabel(w.kind)} · ${w.label} (line ${w.line})`}
            icon={<WebApiKindIcon kind={w.kind} />}
            meta={
              w.delayMs !== undefined ? (
                <span className="rounded bg-violet-500/15 px-1 text-[0.6rem] font-medium tabular-nums text-violet-700 dark:text-violet-300">
                  {w.delayMs}ms
                </span>
              ) : undefined
            }
          />
        ))}
      </AnimatePresence>
    </Region>
  )
}
