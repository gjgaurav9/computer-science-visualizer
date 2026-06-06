/**
 * CallStack — LIFO. The most-recently-pushed frame sits VISUALLY ON TOP, so we
 * render the snapshot stack reversed (last element first). A subtle "base"
 * label anchors the bottom so the LIFO direction is unambiguous.
 */

import { AnimatePresence } from 'motion/react'
import type { RuntimeSnapshot } from '@/state/apply-event'
import { Region } from './Region'
import { Token } from './Token'

export function CallStack({ snapshot }: { snapshot: RuntimeSnapshot }) {
  const frames = snapshot.stack
  // Top of stack = end of array → render reversed so it appears on top.
  const topFirst = [...frames].reverse()

  return (
    <Region
      title="Call stack"
      lane="stack"
      count={frames.length}
      isEmpty={frames.length === 0}
      emptyHint="stack empty"
      bodyClassName="justify-start"
    >
      <AnimatePresence initial={false} mode="popLayout">
        {topFirst.map((f, i) => (
          <Token
            key={f.id}
            id={f.id}
            lane="stack"
            label={f.name}
            title={`${f.name} (line ${f.line})`}
            meta={
              i === 0 ? (
                <span className="rounded bg-sky-500/15 px-1 text-[0.6rem] font-medium text-sky-700 dark:text-sky-300">
                  top
                </span>
              ) : undefined
            }
          />
        ))}
      </AnimatePresence>
    </Region>
  )
}
