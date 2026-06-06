/**
 * Console — log/warn/error output, monospace, newest at the bottom (terminal
 * order). Levels are color-coded via the CONSOLE_LEVEL map. Entries fade in;
 * we key by `seq` (unique + monotonic per the contract).
 */

import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ChevronRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { RuntimeSnapshot } from '@/state/apply-event'
import { Region } from './Region'
import { CONSOLE_LEVEL } from './colors'

export function Console({ snapshot }: { snapshot: RuntimeSnapshot }) {
  const reduce = useReducedMotion()
  const entries = snapshot.consoleEntries
  return (
    <Region
      title="Console"
      lane="neutral"
      isEmpty={entries.length === 0}
      emptyHint="no output yet"
      bodyClassName="justify-start"
    >
      <div className="flex flex-col gap-0.5 font-mono text-xs">
        <AnimatePresence initial={false}>
          {entries.map((c) => (
            <motion.div
              key={c.seq}
              data-level={c.level}
              initial={{ opacity: 0, x: reduce ? 0 : -4 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.15 }}
              className={cn('flex items-start gap-1 leading-relaxed', CONSOLE_LEVEL[c.level])}
            >
              <ChevronRight className="mt-0.5 size-3 shrink-0 opacity-40" aria-hidden="true" />
              <span className="min-w-0 break-words">{c.args.join(' ')}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Region>
  )
}
