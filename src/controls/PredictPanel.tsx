/**
 * Predict-then-run panel (SPEC §7 — the core teaching loop, made prominent).
 *
 * Before running, the user optionally types their predicted console output
 * (one expected log per line). After the run produces real console output, we
 * diff prediction vs reality line-by-line (`predict-diff.ts`):
 *   - matched lines     → green
 *   - first divergence  → bold "your mental model broke HERE" treatment
 *   - missing / extra   → marked distinctly
 *
 * `predictionText` lives in the session store. The actual console lines are
 * read from `useVizStore().snapshot.consoleEntries` so the diff updates live
 * as playback advances (and is "complete" once the stream finishes).
 */

import { useMemo } from 'react'
import { Sparkles, Check, X, ArrowDownToLine, Plus } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { useVizStore } from '@/state/store'
import { useSessionStore } from './session-store'
import { diffPrediction, toLines, type DiffLine } from './predict-diff'

export interface PredictPanelProps {
  /** Show the diff (set true once a run has produced output). */
  revealed: boolean
  className?: string
}

function statusBadge(status: DiffLine['status']) {
  switch (status) {
    case 'match':
      return { Icon: Check, label: 'match', cls: 'text-emerald-600 dark:text-emerald-400' }
    case 'wrong':
      return { Icon: X, label: 'wrong', cls: 'text-red-600 dark:text-red-400' }
    case 'missing':
      return { Icon: ArrowDownToLine, label: 'not emitted', cls: 'text-amber-600 dark:text-amber-400' }
    case 'extra':
      return { Icon: Plus, label: 'unpredicted', cls: 'text-sky-600 dark:text-sky-400' }
  }
}

export function PredictPanel({ revealed, className }: PredictPanelProps) {
  const predictionText = useSessionStore((s) => s.predictionText)
  const setPredictionText = useSessionStore((s) => s.setPredictionText)
  const consoleEntries = useVizStore((s) => s.snapshot.consoleEntries)

  const actualLines = useMemo(
    () => consoleEntries.map((c) => c.args.join(' ')),
    [consoleEntries],
  )

  const result = useMemo(
    () => diffPrediction(toLines(predictionText), actualLines),
    [predictionText, actualLines],
  )

  const hasPrediction = toLines(predictionText).length > 0

  return (
    <Card className={cn('gap-3 py-3', className)} data-slot="predict-panel">
      <CardHeader className="px-3">
        <CardTitle className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          <Sparkles className="size-3.5 text-primary" aria-hidden />
          Predict the output
          {revealed && hasPrediction && (
            <Badge
              variant={result.allMatch ? 'default' : 'destructive'}
              className="ml-auto"
            >
              {result.allMatch
                ? 'Nailed it'
                : `${result.matchedCount}/${result.totalCount} lines`}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>

      <CardContent className="flex flex-col gap-2 px-3">
        {!revealed ? (
          <>
            <label htmlFor="predict-input" className="sr-only">
              Predicted console output, one line per expected log
            </label>
            <textarea
              id="predict-input"
              value={predictionText}
              onChange={(e) => setPredictionText(e.target.value)}
              placeholder={'What will the console print?\nOne line per expected log…'}
              rows={5}
              spellCheck={false}
              className={cn(
                'w-full resize-y rounded-lg border border-border bg-background px-3 py-2',
                'font-mono text-xs leading-5 text-foreground placeholder:text-muted-foreground/60',
                'outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50',
              )}
            />
            <p className="text-[0.7rem] text-muted-foreground">
              Optional — but the learning is in the gap between your guess and reality.
            </p>
          </>
        ) : !hasPrediction ? (
          <p className="py-2 text-center text-xs text-muted-foreground">
            No prediction made. Reset and jot one down to see where your mental model breaks.
          </p>
        ) : (
          <div className="flex flex-col gap-1 font-mono text-xs">
            {result.lines.map((line) => {
              const { Icon, label, cls } = statusBadge(line.status)
              return (
                <div
                  key={line.index}
                  className={cn(
                    'flex items-center gap-2 rounded-md border px-2 py-1',
                    line.status === 'match' &&
                      'border-emerald-300 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40',
                    line.status === 'wrong' &&
                      'border-red-300 bg-red-50 dark:border-red-900 dark:bg-red-950/40',
                    line.status === 'missing' &&
                      'border-amber-300 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40',
                    line.status === 'extra' &&
                      'border-sky-300 bg-sky-50 dark:border-sky-900 dark:bg-sky-950/40',
                    line.isFirstDivergence && 'ring-2 ring-red-500/70 ring-offset-1 ring-offset-background',
                  )}
                >
                  <Icon className={cn('size-3.5 shrink-0', cls)} aria-hidden />
                  <span className="w-6 shrink-0 text-right text-muted-foreground tabular-nums">
                    {line.index + 1}
                  </span>
                  <span className="flex-1 truncate">
                    <span className={cn(line.status === 'extra' && 'text-muted-foreground/50 line-through')}>
                      {line.predicted ?? '—'}
                    </span>
                    {line.status === 'wrong' && (
                      <span className="text-muted-foreground">
                        {' → got '}
                        <span className="font-semibold text-foreground">{line.actual}</span>
                      </span>
                    )}
                    {line.status === 'extra' && (
                      <span className="font-semibold text-foreground"> {line.actual}</span>
                    )}
                  </span>
                  <span className={cn('shrink-0 text-[0.65rem] uppercase', cls)}>{label}</span>
                </div>
              )
            })}

            {result.firstDivergenceIndex !== null && (
              <p className="mt-1 text-[0.7rem] font-medium text-red-600 dark:text-red-400">
                ⚡ Your mental model broke at line {result.firstDivergenceIndex + 1}.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export default PredictPanel
