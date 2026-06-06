/**
 * RunLoop color system (SPEC.md §7).
 *
 * Four runtime "lanes" — macrotask · microtask · nextTick · Web-API — must be
 * visually distinct AND consistent everywhere a token appears. The shadcn theme
 * tokens are intentionally monochrome (oklch greys), so the lane hues live here
 * as an explicit, exported map that every viz layer (and Phase-2 integration)
 * reuses. Each lane carries Tailwind utility class fragments tuned for good
 * contrast in both light and dark mode.
 *
 * `kind` is the contract's WebApiItem.kind; all in-flight Web-API tokens share
 * the Web-API lane, but we keep per-kind icons separately (see icons.tsx).
 */

export type Lane = 'macrotask' | 'microtask' | 'nextTick' | 'webapi' | 'stack' | 'neutral'

export interface LaneStyle {
  /** Human label for legends / aria. */
  label: string
  /** Card/region accent border + subtle bg (container chrome). */
  surface: string
  /** Token chip: border + bg + text, light & dark. */
  chip: string
  /** Solid swatch (legend dots, ring marker) — bg only. */
  swatch: string
  /** Text-only accent (headings, captions). */
  text: string
  /** Ring / glow color for pulses. */
  ring: string
}

/**
 * The single source of lane styling. Hues chosen for separation on the color
 * wheel and AA-ish contrast on both backgrounds:
 *   macrotask = amber/orange · microtask = emerald/green ·
 *   nextTick = rose/red · webapi = violet/purple · stack = sky/blue.
 */
export const LANE: Record<Lane, LaneStyle> = {
  macrotask: {
    label: 'Macrotask',
    surface: 'border-amber-300/70 bg-amber-50/40 dark:border-amber-700/50 dark:bg-amber-950/30',
    chip: 'border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-600 dark:bg-amber-900/70 dark:text-amber-100',
    swatch: 'bg-amber-400 dark:bg-amber-500',
    text: 'text-amber-700 dark:text-amber-300',
    ring: 'ring-amber-400/70 dark:ring-amber-500/60',
  },
  microtask: {
    label: 'Microtask',
    surface: 'border-emerald-300/70 bg-emerald-50/40 dark:border-emerald-700/50 dark:bg-emerald-950/30',
    chip: 'border-emerald-400 bg-emerald-100 text-emerald-950 dark:border-emerald-600 dark:bg-emerald-900/70 dark:text-emerald-100',
    swatch: 'bg-emerald-400 dark:bg-emerald-500',
    text: 'text-emerald-700 dark:text-emerald-300',
    ring: 'ring-emerald-400/70 dark:ring-emerald-500/60',
  },
  nextTick: {
    label: 'process.nextTick',
    surface: 'border-rose-300/70 bg-rose-50/40 dark:border-rose-700/50 dark:bg-rose-950/30',
    chip: 'border-rose-400 bg-rose-100 text-rose-950 dark:border-rose-600 dark:bg-rose-900/70 dark:text-rose-100',
    swatch: 'bg-rose-400 dark:bg-rose-500',
    text: 'text-rose-700 dark:text-rose-300',
    ring: 'ring-rose-400/70 dark:ring-rose-500/60',
  },
  webapi: {
    label: 'Web API',
    surface: 'border-violet-300/70 bg-violet-50/40 dark:border-violet-700/50 dark:bg-violet-950/30',
    chip: 'border-violet-400 bg-violet-100 text-violet-950 dark:border-violet-600 dark:bg-violet-900/70 dark:text-violet-100',
    swatch: 'bg-violet-400 dark:bg-violet-500',
    text: 'text-violet-700 dark:text-violet-300',
    ring: 'ring-violet-400/70 dark:ring-violet-500/60',
  },
  stack: {
    label: 'Call stack',
    surface: 'border-sky-300/70 bg-sky-50/40 dark:border-sky-700/50 dark:bg-sky-950/30',
    chip: 'border-sky-400 bg-sky-100 text-sky-950 dark:border-sky-600 dark:bg-sky-900/70 dark:text-sky-100',
    swatch: 'bg-sky-400 dark:bg-sky-500',
    text: 'text-sky-700 dark:text-sky-300',
    ring: 'ring-sky-400/70 dark:ring-sky-500/60',
  },
  neutral: {
    label: 'Neutral',
    surface: 'border-border bg-muted/30',
    chip: 'border-border bg-muted text-foreground',
    swatch: 'bg-muted-foreground',
    text: 'text-muted-foreground',
    ring: 'ring-ring/60',
  },
}

/** Console level → text styling (monospace handled by the region). */
export const CONSOLE_LEVEL: Record<'log' | 'warn' | 'error', string> = {
  log: 'text-foreground',
  warn: 'text-amber-600 dark:text-amber-400',
  error: 'text-red-600 dark:text-red-400',
}
