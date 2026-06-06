/**
 * Runtime selector (SPEC §7): Browser · Node · Side-by-side, plus a Node
 * version toggle (10 / ≥18). The version toggle only matters for node /
 * side-by-side, so it's disabled (greyed) in browser-only mode.
 *
 * State lives in `useSessionStore`. Phase 2 reads `mode` + `nodeVersion` to
 * build the engine run(s): side-by-side ⇒ two runs (browser + node) diffed.
 */

import { Globe, Server, Columns2 } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSessionStore, type ViewMode, type NodeVersion } from './session-store'

const MODES: { value: ViewMode; label: string; icon: typeof Globe }[] = [
  { value: 'browser', label: 'Browser', icon: Globe },
  { value: 'node', label: 'Node', icon: Server },
  { value: 'side-by-side', label: 'Side-by-side', icon: Columns2 },
]

const VERSIONS: { value: NodeVersion; label: string }[] = [
  { value: '10', label: 'Node 10' },
  { value: '18', label: 'Node ≥18' },
]

export interface RuntimeSelectorProps {
  className?: string
}

export function RuntimeSelector({ className }: RuntimeSelectorProps) {
  const mode = useSessionStore((s) => s.mode)
  const setMode = useSessionStore((s) => s.setMode)
  const nodeVersion = useSessionStore((s) => s.nodeVersion)
  const setNodeVersion = useSessionStore((s) => s.setNodeVersion)

  const versionEnabled = mode !== 'browser'

  return (
    <div className={cn('flex flex-wrap items-center gap-3', className)}>
      <div
        className="flex items-center gap-0.5 rounded-lg border border-border bg-background p-0.5"
        role="radiogroup"
        aria-label="Runtime"
      >
        {MODES.map(({ value, label, icon: Icon }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={mode === value}
            onClick={() => setMode(value)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors outline-none',
              'focus-visible:ring-2 focus-visible:ring-ring/50',
              mode === value
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
          >
            <Icon className="size-3.5" aria-hidden />
            {label}
          </button>
        ))}
      </div>

      <div
        className={cn(
          'flex items-center gap-0.5 rounded-lg border border-border bg-background p-0.5 transition-opacity',
          !versionEnabled && 'pointer-events-none opacity-40',
        )}
        role="radiogroup"
        aria-label="Node version"
        aria-disabled={!versionEnabled}
      >
        {VERSIONS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={nodeVersion === value}
            tabIndex={versionEnabled ? 0 : -1}
            disabled={!versionEnabled}
            onClick={() => setNodeVersion(value)}
            className={cn(
              'rounded-md px-2 py-1 text-xs font-medium tabular-nums transition-colors outline-none',
              'focus-visible:ring-2 focus-visible:ring-ring/50',
              nodeVersion === value
                ? 'bg-secondary text-secondary-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )}
            title={value === '10' ? 'Node <11 drain-per-phase (historical)' : 'Node ≥11 drain-per-callback'}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  )
}

export default RuntimeSelector
