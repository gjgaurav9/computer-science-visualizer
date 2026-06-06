/**
 * Scenario gallery (SPEC §7): a grid of scenario cards with verdict badges,
 * click → callback.
 *
 * Takes scenarios as PROPS — it does NOT import from src/examples (Agent D
 * owns content; Phase 2 wires them together). The accepted shape is a
 * generalization of `MockScenario` that drops the heavy `events` array so any
 * source (mocks now, real content later) can feed it.
 */

import { cn } from '@/lib/utils'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { MOCK_SCENARIOS, type Verdict } from '@/contract/mock-stream'

/** Minimal scenario descriptor the gallery needs to render a card. */
export interface GalleryScenario {
  id: string
  title: string
  verdict: Verdict
  host: 'browser' | 'node'
  nodeVersion?: '10' | '18'
  code: string
  /** Optional one-line teaser (Agent D content can supply this). */
  blurb?: string
}

/** SPEC §6 verdict colors — kept consistent across the app. */
const VERDICT_STYLES: Record<Verdict, string> = {
  SAME: 'border-emerald-400/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  DIFFERS: 'border-red-400/40 bg-red-500/10 text-red-700 dark:text-red-300',
  VERSION: 'border-amber-400/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  'NODE-ONLY': 'border-violet-400/40 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  'BROWSER-ONLY': 'border-sky-400/40 bg-sky-500/10 text-sky-700 dark:text-sky-300',
}

export function VerdictBadge({ verdict, className }: { verdict: Verdict; className?: string }) {
  return (
    <Badge
      variant="outline"
      data-verdict={verdict}
      className={cn('font-mono text-[0.65rem] tracking-tight', VERDICT_STYLES[verdict], className)}
    >
      {verdict}
    </Badge>
  )
}

export interface ScenarioGalleryProps {
  scenarios: GalleryScenario[]
  /** Currently-selected scenario id (for active styling). */
  selectedId?: string
  onSelect: (scenario: GalleryScenario) => void
  className?: string
}

export function ScenarioGallery({
  scenarios,
  selectedId,
  onSelect,
  className,
}: ScenarioGalleryProps) {
  return (
    <div
      className={cn('grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3', className)}
      role="list"
      aria-label="Scenario gallery"
    >
      {scenarios.map((s) => {
        const active = s.id === selectedId
        return (
          <Card
            key={s.id}
            role="listitem"
            tabIndex={0}
            onClick={() => onSelect(s)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onSelect(s)
              }
            }}
            className={cn(
              'group cursor-pointer gap-2 py-3 transition-all outline-none',
              'hover:ring-2 hover:ring-ring/30 focus-visible:ring-2 focus-visible:ring-ring/60',
              active && 'ring-2 ring-primary',
            )}
            aria-pressed={active}
          >
            <div className="flex items-start justify-between gap-2 px-3">
              <h3 className="text-sm leading-snug font-medium">{s.title}</h3>
              <VerdictBadge verdict={s.verdict} />
            </div>
            <div className="flex items-center gap-2 px-3 text-[0.7rem] text-muted-foreground">
              <span className="capitalize">{s.host}</span>
              {s.nodeVersion && <span className="tabular-nums">· v{s.nodeVersion}</span>}
            </div>
            {s.blurb && <p className="px-3 text-xs text-muted-foreground">{s.blurb}</p>}
          </Card>
        )
      })}
    </div>
  )
}

/**
 * Default export: a gallery pre-wired to the mock scenarios, for the dev
 * playground / standalone demo. Phase 2 replaces the `scenarios` prop with
 * Agent D's real content catalog.
 */
export function MockScenarioGallery(
  props: Omit<ScenarioGalleryProps, 'scenarios'> & { scenarios?: GalleryScenario[] },
) {
  const scenarios = props.scenarios ?? MOCK_SCENARIOS.map(({ id, title, verdict, host, nodeVersion, code }) => ({
    id,
    title,
    verdict,
    host,
    nodeVersion,
    code,
  }))
  return <ScenarioGallery {...props} scenarios={scenarios} />
}

export default MockScenarioGallery
