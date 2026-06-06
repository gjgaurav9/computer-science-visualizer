/**
 * Queue regions — FIFO task / microtask / nextTick queues.
 *
 * All three share QueueRegion: front-of-queue (next to run) is the FIRST array
 * element, flagged "next". Tokens carry their contract id so a task that came
 * from a Web API animates in from the WebApis region (shared layoutId).
 *
 * NextTickQueue (Node only) gets a "jumps the line" affordance: a small caption
 * reminding that nextTick drains before the microtask queue.
 */

import { AnimatePresence } from 'motion/react'
import { ArrowDown } from 'lucide-react'
import type { QueueItem, RuntimeSnapshot } from '@/state/apply-event'
import { Region } from './Region'
import { Token } from './Token'
import { type Lane } from './colors'

function QueueRegion({
  title,
  lane,
  items,
  emptyHint,
  footer,
}: {
  title: string
  lane: Lane
  items: QueueItem[]
  emptyHint: string
  footer?: React.ReactNode
}) {
  return (
    <Region
      title={title}
      lane={lane}
      count={items.length}
      isEmpty={items.length === 0}
      emptyHint={emptyHint}
      headerAccessory={
        items.length > 1 ? (
          <span className="flex items-center gap-0.5 text-[0.6rem] text-muted-foreground/70">
            FIFO <ArrowDown className="size-2.5" aria-hidden="true" />
          </span>
        ) : undefined
      }
    >
      <AnimatePresence initial={false} mode="popLayout">
        {items.map((q, i) => (
          <Token
            key={q.id}
            id={q.id}
            lane={lane}
            label={q.label}
            meta={
              i === 0 ? (
                <span className="rounded bg-foreground/10 px-1 text-[0.6rem] font-medium">next</span>
              ) : undefined
            }
          />
        ))}
      </AnimatePresence>
      {footer}
    </Region>
  )
}

export function TaskQueue({ snapshot }: { snapshot: RuntimeSnapshot }) {
  return (
    <QueueRegion
      title="Task queue (macrotasks)"
      lane="macrotask"
      items={snapshot.taskQueue}
      emptyHint="no pending tasks"
    />
  )
}

export function MicrotaskQueue({ snapshot }: { snapshot: RuntimeSnapshot }) {
  return (
    <QueueRegion
      title="Microtask queue"
      lane="microtask"
      items={snapshot.microtaskQueue}
      emptyHint="no pending microtasks"
    />
  )
}

export function NextTickQueue({ snapshot }: { snapshot: RuntimeSnapshot }) {
  return (
    <QueueRegion
      title="nextTick queue"
      lane="nextTick"
      items={snapshot.nextTickQueue}
      emptyHint="no pending nextTicks"
      footer={
        snapshot.nextTickQueue.length > 0 ? (
          <p className="mt-1 px-0.5 text-[0.6rem] leading-tight text-rose-700/80 dark:text-rose-300/80">
            ⤴ jumps the line — drains before microtasks
          </p>
        ) : null
      }
    />
  )
}
