/**
 * DevGallery — self-contained demo harness for the visualization module
 * (SPEC.md §8, Agent B deliverable). It is the ONLY viz file that touches the
 * Zustand store; every other component is props-only. It lets a developer (and
 * GATE 1 review) drive all the regions/animations off the mock streams with
 * step / scrub / play controls, and preview the side-by-side composition.
 *
 * Mount this from a dev route in Phase 2 (App.tsx integration is not ours).
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Play, Pause, SkipBack, StepForward, StepBack, RotateCcw } from 'lucide-react'
import { MOCK_SCENARIOS, getMockScenario } from '@/contract/mock-stream'
import { useVizStore } from '@/state/store'
import { replay } from '@/state/apply-event'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { RuntimeView, type HostInfo } from './RuntimeView'
import { RuntimeViewSideBySide } from './RuntimeViewSideBySide'

const PLAY_INTERVAL_MS = 650

export function DevGallery() {
  const [scenarioId, setScenarioId] = useState(MOCK_SCENARIOS[0].id)
  const [sideBySide, setSideBySide] = useState(false)
  const [playing, setPlaying] = useState(false)

  const scenario = getMockScenario(scenarioId)
  const { events, cursor, snapshot, loadEvents, seek, stepForward, stepBack } = useVizStore()

  useEffect(() => {
    loadEvents(getMockScenario(scenarioId).events)
    setPlaying(false)
  }, [scenarioId, loadEvents])

  // Simple auto-play ticker for the harness (real playback engine is Phase 2/Agent C).
  const timer = useRef<ReturnType<typeof setInterval> | null>(null)
  useEffect(() => {
    if (!playing) return
    timer.current = setInterval(() => {
      const s = useVizStore.getState()
      if (s.cursor >= s.events.length) {
        setPlaying(false)
      } else {
        s.stepForward()
      }
    }, PLAY_INTERVAL_MS)
    return () => {
      if (timer.current) clearInterval(timer.current)
    }
  }, [playing])

  const host: HostInfo = { host: scenario.host, nodeVersion: scenario.nodeVersion }

  // For the side-by-side demo we pair S1 browser vs S1 node at the same cursor,
  // showing the composition working off two independent snapshots.
  const pair = useMemo(() => {
    const left = getMockScenario('s1-browser')
    const right = getMockScenario('s1-node')
    return { left, right }
  }, [])
  const pairLeftSnap = useMemo(() => replay(pair.left.events, cursor), [pair, cursor])
  const pairRightSnap = useMemo(() => replay(pair.right.events, cursor), [pair, cursor])

  const atStart = cursor === 0
  const atEnd = cursor >= events.length

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col gap-4 p-4 md:p-6">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">RunLoop · Viz Gallery</h1>
          <p className="text-sm text-muted-foreground">
            Agent B demo harness — all regions driven off mock streams.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline">{scenario.verdict}</Badge>
          <Button
            size="sm"
            variant={sideBySide ? 'default' : 'outline'}
            onClick={() => setSideBySide((v) => !v)}
          >
            Side-by-side demo
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap gap-1.5">
        {MOCK_SCENARIOS.map((s) => (
          <Button
            key={s.id}
            size="sm"
            variant={s.id === scenarioId ? 'default' : 'outline'}
            onClick={() => setScenarioId(s.id)}
          >
            {s.title}
          </Button>
        ))}
      </div>

      {/* Playback controls. */}
      <div className="flex items-center gap-2 rounded-lg border bg-card/50 p-2">
        <Button size="icon" variant="outline" onClick={() => seek(0)} disabled={atStart} aria-label="To start">
          <SkipBack className="size-4" />
        </Button>
        <Button size="icon" variant="outline" onClick={stepBack} disabled={atStart} aria-label="Step back">
          <StepBack className="size-4" />
        </Button>
        <Button
          size="icon"
          onClick={() => setPlaying((p) => !p)}
          disabled={atEnd && !playing}
          aria-label={playing ? 'Pause' : 'Play'}
        >
          {playing ? <Pause className="size-4" /> : <Play className="size-4" />}
        </Button>
        <Button size="icon" variant="outline" onClick={stepForward} disabled={atEnd} aria-label="Step forward">
          <StepForward className="size-4" />
        </Button>
        <Button
          size="icon"
          variant="outline"
          onClick={() => {
            setPlaying(false)
            seek(0)
          }}
          aria-label="Reset"
        >
          <RotateCcw className="size-4" />
        </Button>
        <input
          type="range"
          min={0}
          max={events.length}
          value={cursor}
          onChange={(e) => {
            setPlaying(false)
            seek(Number(e.target.value))
          }}
          className="flex-1 accent-foreground"
          aria-label="Timeline scrubber"
        />
        <span className="w-16 text-right font-mono text-xs tabular-nums text-muted-foreground">
          {cursor}/{events.length}
        </span>
      </div>

      {sideBySide ? (
        <RuntimeViewSideBySide
          left={{ snapshot: pairLeftSnap, host: { host: 'browser' }, title: 'Browser' }}
          right={{ snapshot: pairRightSnap, host: { host: 'node', nodeVersion: '18' }, title: 'Node 18' }}
          divergenceSeq={undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
          <CodePanel code={scenario.code} currentLine={snapshot.currentLine} host={host} />
          <RuntimeView snapshot={snapshot} host={host} />
        </div>
      )}
    </div>
  )
}

/** Minimal read-only code panel with current-line highlight (real editor = Agent C). */
function CodePanel({
  code,
  currentLine,
  host,
}: {
  code: string
  currentLine: number | null
  host: HostInfo
}) {
  const lines = code.split('\n')
  return (
    <div className="flex h-fit flex-col gap-1.5 rounded-lg border bg-card/60 p-3">
      <div className="flex items-center justify-between">
        <h3 className="text-[0.7rem] font-semibold uppercase tracking-wide text-muted-foreground">Code</h3>
        <span className="rounded bg-muted px-1.5 py-0.5 text-[0.65rem] text-muted-foreground">
          {host.host === 'node' ? `Node ${host.nodeVersion ?? '18'}` : 'Browser'}
        </span>
      </div>
      <pre className="overflow-x-auto text-xs leading-5">
        {lines.map((text, i) => (
          <div
            key={i}
            className={cn(
              'flex gap-2 rounded px-1',
              currentLine === i + 1 && 'bg-yellow-200/80 dark:bg-yellow-500/20',
            )}
          >
            <span className="select-none text-muted-foreground/40 tabular-nums">{i + 1}</span>
            <span className="font-mono">{text || ' '}</span>
          </div>
        ))}
      </pre>
    </div>
  )
}
