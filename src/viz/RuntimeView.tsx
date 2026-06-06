/**
 * RuntimeView — one host column. Arranges the regions sensibly and adds the
 * host-specific extras:
 *   • browser → microtask-checkpoint + render-step beats
 *   • node    → libuv phase ring + nextTick queue
 *
 * Everything is wrapped in a single Motion LayoutGroup so a token's shared
 * layoutId animates as it moves BETWEEN regions (Web API → task queue → call
 * stack). The component is fully presentational: it takes a RuntimeSnapshot and
 * the host descriptor as props and holds no playback state.
 */

import { LayoutGroup, MotionConfig, useReducedMotion } from 'motion/react'
import type { RuntimeSnapshot } from '@/state/apply-event'
import { cn } from '@/lib/utils'
import { CallStack } from './CallStack'
import { WebApis } from './WebApis'
import { TaskQueue, MicrotaskQueue, NextTickQueue } from './Queues'
import { Console } from './Console'
import { EventLoopIndicator } from './EventLoopIndicator'
import { PhaseRing } from './PhaseRing'
import { MicrotaskCheckpoint, RenderBeat } from './BrowserBeats'
import { ColorLegend } from './ColorLegend'

export interface HostInfo {
  host: 'browser' | 'node'
  nodeVersion?: '10' | '18'
}

export interface RuntimeViewProps {
  snapshot: RuntimeSnapshot
  host: HostInfo
  /** Optional column heading (used by side-by-side). */
  title?: string
  className?: string
  /** When true, this view shares an OUTER LayoutGroup (side-by-side supplies it). */
  noLayoutGroup?: boolean
}

function ViewBody({ snapshot, host, title }: RuntimeViewProps) {
  const isNode = host.host === 'node'
  return (
    <div className="flex h-full flex-col gap-3">
      {title && (
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">{title}</h2>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[0.65rem] font-medium text-muted-foreground">
            {isNode ? `Node ${host.nodeVersion ?? '18'}` : 'Browser'}
          </span>
        </div>
      )}

      <EventLoopIndicator snapshot={snapshot} />

      {/* Host-specific rhythm row. */}
      {isNode ? (
        <div className="flex justify-center rounded-lg border bg-card/40 py-2">
          <PhaseRing nodePhase={snapshot.nodePhase} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <MicrotaskCheckpoint snapshot={snapshot} />
          <RenderBeat snapshot={snapshot} />
        </div>
      )}

      <ColorLegend host={host.host} />

      {/* Region grid: stack + web-apis on top, queues below. */}
      <div className="grid grid-cols-2 gap-2">
        <CallStack snapshot={snapshot} />
        <WebApis snapshot={snapshot} />
        <TaskQueue snapshot={snapshot} />
        <MicrotaskQueue snapshot={snapshot} />
        {isNode && <NextTickQueue snapshot={snapshot} />}
      </div>

      <Console snapshot={snapshot} />

      {snapshot.error && (
        <div
          role="alert"
          className="rounded-md border border-red-400 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-700 dark:bg-red-950/50 dark:text-red-300"
        >
          <span className="font-semibold">{snapshot.error.api ?? 'RuntimeError'}: </span>
          {snapshot.error.message}
          {snapshot.error.line != null && <span className="opacity-70"> (line {snapshot.error.line})</span>}
        </div>
      )}
    </div>
  )
}

export function RuntimeView(props: RuntimeViewProps) {
  const reduce = useReducedMotion()
  const body = <ViewBody {...props} />
  // Group id keyed by host so browser|node columns don't try to share tokens.
  const grouped = props.noLayoutGroup ? body : <LayoutGroup id={`rv-${props.host.host}`}>{body}</LayoutGroup>
  return (
    <div className={cn('min-w-0', props.className)}>
      <MotionConfig reducedMotion={reduce ? 'always' : 'never'}>{grouped}</MotionConfig>
    </div>
  )
}
