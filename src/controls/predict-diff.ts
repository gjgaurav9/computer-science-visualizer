/**
 * Predict-then-run diff (SPEC §7, core teaching loop).
 *
 * Compares the user's predicted console output (one expected log per line)
 * against the real output, line by line, and pinpoints the FIRST divergence —
 * "the point where your mental model broke."
 *
 * The diff is intentionally positional (line N predicted vs line N actual)
 * rather than an LCS edit-distance diff: the teaching value is in "you thought
 * line 3 would be X but it was Y", and the first mismatch is the headline. A
 * smarter alignment would hide exactly the ordering bug we want to surface.
 */

export type LineStatus =
  | 'match' // predicted === actual at this position
  | 'wrong' // both present but differ (this is where the model broke)
  | 'missing' // predicted a line, but actual output had none here (over-predicted)
  | 'extra' // actual produced a line the user didn't predict (under-predicted)

export interface DiffLine {
  /** 0-based position in the aligned output. */
  index: number
  predicted: string | null
  actual: string | null
  status: LineStatus
  /** True for the single first-divergence line (UI highlights this hard). */
  isFirstDivergence: boolean
}

export interface PredictDiffResult {
  lines: DiffLine[]
  /** Index of the first non-match line, or null if prediction was perfect. */
  firstDivergenceIndex: number | null
  /** True only when every line matched and counts were equal. */
  allMatch: boolean
  matchedCount: number
  totalCount: number
}

/** Split raw textarea / console text into comparable lines (trimmed, no blanks). */
export function toLines(text: string): string[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
}

/**
 * Diff predicted vs actual console lines.
 *
 * @param predicted raw prediction lines (already split & trimmed)
 * @param actual    raw actual console lines (already split & trimmed)
 */
export function diffPrediction(predicted: string[], actual: string[]): PredictDiffResult {
  const n = Math.max(predicted.length, actual.length)
  const lines: DiffLine[] = []
  let firstDivergenceIndex: number | null = null
  let matchedCount = 0

  for (let i = 0; i < n; i++) {
    const p = i < predicted.length ? predicted[i] : null
    const a = i < actual.length ? actual[i] : null

    let status: LineStatus
    if (p !== null && a !== null) {
      status = p === a ? 'match' : 'wrong'
    } else if (p !== null) {
      status = 'missing' // predicted but no actual at this position
    } else {
      status = 'extra' // actual but not predicted
    }

    if (status === 'match') {
      matchedCount++
    } else if (firstDivergenceIndex === null) {
      firstDivergenceIndex = i
    }

    lines.push({ index: i, predicted: p, actual: a, status, isFirstDivergence: false })
  }

  if (firstDivergenceIndex !== null) {
    lines[firstDivergenceIndex].isFirstDivergence = true
  }

  return {
    lines,
    firstDivergenceIndex,
    allMatch: firstDivergenceIndex === null && predicted.length === actual.length,
    matchedCount,
    totalCount: n,
  }
}

/** Convenience: diff from raw strings (the textarea + joined console). */
export function diffPredictionText(predictedText: string, actualText: string): PredictDiffResult {
  return diffPrediction(toLines(predictedText), toLines(actualText))
}
