/**
 * GATE 0 smoke render — proves contract → mocks → reducer → UI wiring.
 * Deliberately minimal and self-contained: the real visualization (Motion
 * animations, phase ring, render beat) is Phase 1, Agent B, in src/viz/**.
 */

import { useEffect, useState } from 'react'
import { MOCK_SCENARIOS, getMockScenario } from '@/contract/mock-stream'
import { useVizStore } from '@/state/store'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

function Region({ title, items, tone }: { title: string; items: { id: string; label: string }[]; tone: string }) {
  return (
    <Card className="gap-2 py-3">
      <CardHeader className="px-3">
        <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex min-h-16 flex-col gap-1 px-3">
        {items.length === 0 && <span className="text-xs text-muted-foreground/50">empty</span>}
        {items.map((item) => (
          <div key={item.id} className={`rounded-md border px-2 py-1 font-mono text-xs ${tone}`}>
            {item.label}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export default function App() {
  const [scenarioId, setScenarioId] = useState(MOCK_SCENARIOS[0].id)
  const scenario = getMockScenario(scenarioId)
  const { events, cursor, snapshot, loadEvents, seek, stepForward, stepBack } = useVizStore()

  useEffect(() => {
    loadEvents(getMockScenario(scenarioId).events)
  }, [scenarioId, loadEvents])

  const codeLines = scenario.code.split('\n')

  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col gap-4 p-6">
      <header className="flex items-baseline justify-between">
        <div>
          <h1 className="text-xl font-semibold">RunLoop</h1>
          <p className="text-sm text-muted-foreground">GATE 0 smoke render — mock streams only, no engine yet</p>
        </div>
        <Badge variant="outline">{scenario.verdict}</Badge>
      </header>

      <div className="flex flex-wrap gap-2">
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

      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={stepBack} disabled={cursor === 0}>
          ← Step back
        </Button>
        <Button size="sm" onClick={stepForward} disabled={cursor >= events.length}>
          Step →
        </Button>
        <input
          type="range"
          min={0}
          max={events.length}
          value={cursor}
          onChange={(e) => seek(Number(e.target.value))}
          className="flex-1"
          aria-label="Timeline scrubber"
        />
        <span className="w-20 text-right font-mono text-xs text-muted-foreground">
          {cursor}/{events.length}
        </span>
      </div>

      <div className="rounded-md border bg-muted/30 px-3 py-2 text-sm">
        <span className="font-medium">{snapshot.loop?.phase ?? '—'}</span>
        <span className="text-muted-foreground"> · {snapshot.loop?.why ?? 'press Step to begin'}</span>
        {snapshot.nodePhase && <Badge className="ml-2" variant="secondary">libuv: {snapshot.nodePhase}</Badge>}
        {snapshot.renderCount > 0 && <Badge className="ml-2" variant="secondary">renders: {snapshot.renderCount}</Badge>}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="gap-2 py-3 md:col-span-1">
          <CardHeader className="px-3">
            <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Code · {scenario.host}{scenario.nodeVersion ? ` ${scenario.nodeVersion}` : ''}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-3">
            <pre className="text-xs leading-5">
              {codeLines.map((text, i) => (
                <div
                  key={i}
                  className={`rounded px-1 ${snapshot.currentLine === i + 1 ? 'bg-yellow-200 dark:bg-yellow-900' : ''}`}
                >
                  {text || ' '}
                </div>
              ))}
            </pre>
          </CardContent>
        </Card>

        <div className="grid grid-cols-2 gap-3 md:col-span-2">
          <Region
            title="Call stack"
            items={[...snapshot.stack].reverse().map((f) => ({ id: f.id, label: f.name }))}
            tone="border-blue-300 bg-blue-50 dark:border-blue-800 dark:bg-blue-950"
          />
          <Region
            title="Web APIs"
            items={snapshot.webApis.map((w) => ({ id: w.id, label: w.label }))}
            tone="border-purple-300 bg-purple-50 dark:border-purple-800 dark:bg-purple-950"
          />
          <Region
            title="Task queue"
            items={snapshot.taskQueue}
            tone="border-orange-300 bg-orange-50 dark:border-orange-800 dark:bg-orange-950"
          />
          <Region
            title="Microtask queue"
            items={snapshot.microtaskQueue}
            tone="border-green-300 bg-green-50 dark:border-green-800 dark:bg-green-950"
          />
          {scenario.host === 'node' && (
            <Region
              title="nextTick queue"
              items={snapshot.nextTickQueue}
              tone="border-red-300 bg-red-50 dark:border-red-800 dark:bg-red-950"
            />
          )}
          <Card className="col-span-2 gap-2 py-3">
            <CardHeader className="px-3">
              <CardTitle className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Console
              </CardTitle>
            </CardHeader>
            <CardContent className="min-h-16 px-3 font-mono text-xs">
              {snapshot.consoleEntries.map((c) => (
                <div key={c.seq} className={c.level === 'error' ? 'text-red-600' : ''}>
                  {c.args.join(' ')}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
