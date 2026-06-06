/**
 * DevPlayground — Agent C's self-contained demo harness.
 *
 * Composes editor + playback controls + runtime selector + predict panel +
 * scenario gallery + share button against the real `useVizStore` and the mock
 * event streams. This proves the Phase-1 controls pieces work end-to-end off
 * mocks WITHOUT the engine and WITHOUT Agent B's pretty visualization (the
 * snapshot is rendered minimally here — a few text panels).
 *
 * Not wired into App.tsx (that's the GATE-0 smoke render; integration is
 * Phase 2). Render this component manually to exercise the controls.
 */

import { useEffect, useState } from 'react'
import { MOCK_SCENARIOS, getMockScenario } from '@/contract/mock-stream'
import { useVizStore } from '@/state/store'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { CodeEditor } from '@/editor/CodeEditor'
import { PlaybackControls } from './PlaybackControls'
import { RuntimeSelector } from './RuntimeSelector'
import { PredictPanel } from './PredictPanel'
import { ShareButton } from './ShareButton'
import { MockScenarioGallery, type GalleryScenario } from './ScenarioGallery'
import { useSessionStore } from './session-store'

function MiniRegion({ title, items, tone }: { title: string; items: { id: string; label: string }[]; tone: string }) {
  return (
    <Card size="sm" className="gap-1.5">
      <CardHeader className="px-3">
        <CardTitle className="text-[0.7rem] font-semibold tracking-wide text-muted-foreground uppercase">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex min-h-12 flex-col gap-1 px-3">
        {items.length === 0 && <span className="text-xs text-muted-foreground/40">empty</span>}
        {items.map((i) => (
          <div key={i.id} className={`rounded-md border px-2 py-0.5 font-mono text-[0.7rem] ${tone}`}>
            {i.label}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export default function DevPlayground() {
  const [scenarioId, setScenarioId] = useState(MOCK_SCENARIOS[0].id)

  const code = useSessionStore((s) => s.code)
  const setCode = useSessionStore((s) => s.setCode)
  const loadScenario = useSessionStore((s) => s.loadScenario)

  const { cursor, snapshot, loadEvents } = useVizStore()
  const running = cursor > 0

  // Load the selected scenario's events into the playback store + its code into
  // the editor whenever the selection changes.
  useEffect(() => {
    const sc = getMockScenario(scenarioId)
    loadEvents(sc.events)
    loadScenario({ code: sc.code, host: sc.host, nodeVersion: sc.nodeVersion })
  }, [scenarioId, loadEvents, loadScenario])

  const onSelectScenario = (g: GalleryScenario) => setScenarioId(g.id)

  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col gap-4 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">RunLoop · Controls Playground</h1>
          <p className="text-sm text-muted-foreground">
            Agent C demo — editor + playback + predict + gallery off mock streams
          </p>
        </div>
        <div className="flex items-center gap-2">
          <RuntimeSelector />
          <ShareButton />
        </div>
      </header>

      <PlaybackControls />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex flex-col gap-4">
          <Card className="gap-2 py-3">
            <CardHeader className="px-3">
              <CardTitle className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                Editor
                {running && <Badge variant="secondary">read-only during run</Badge>}
              </CardTitle>
            </CardHeader>
            <CardContent className="px-3">
              <CodeEditor
                value={code}
                onChange={setCode}
                readOnly={running}
                highlightLine={snapshot.currentLine}
                className="h-48 overflow-auto rounded-lg border border-border"
                aria-label="Scenario source code"
              />
            </CardContent>
          </Card>

          <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
            <span className="font-medium">{snapshot.loop?.phase ?? '—'}</span>
            <span className="text-muted-foreground"> · {snapshot.loop?.why ?? 'press Run/Step'}</span>
            {snapshot.nodePhase && <Badge className="ml-2" variant="secondary">libuv: {snapshot.nodePhase}</Badge>}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <MiniRegion
              title="Call stack"
              items={[...snapshot.stack].reverse().map((f) => ({ id: f.id, label: f.name }))}
              tone="border-blue-300 bg-blue-50 dark:border-blue-800 dark:bg-blue-950"
            />
            <MiniRegion
              title="Web APIs"
              items={snapshot.webApis.map((w) => ({ id: w.id, label: w.label }))}
              tone="border-purple-300 bg-purple-50 dark:border-purple-800 dark:bg-purple-950"
            />
            <MiniRegion
              title="Task queue"
              items={snapshot.taskQueue}
              tone="border-orange-300 bg-orange-50 dark:border-orange-800 dark:bg-orange-950"
            />
            <MiniRegion
              title="Microtasks"
              items={snapshot.microtaskQueue}
              tone="border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950"
            />
            <MiniRegion
              title="nextTick"
              items={snapshot.nextTickQueue}
              tone="border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950"
            />
            <MiniRegion
              title="Console"
              items={snapshot.consoleEntries.map((c) => ({ id: String(c.seq), label: c.args.join(' ') }))}
              tone="border-zinc-300 bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900"
            />
          </div>
        </div>

        <PredictPanel revealed={cursor >= useVizStore.getState().events.length && cursor > 0} />
      </div>

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold">Scenario gallery</h2>
        <MockScenarioGallery selectedId={scenarioId} onSelect={onSelectScenario} />
      </section>
    </div>
  )
}
