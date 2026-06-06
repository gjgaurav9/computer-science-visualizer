import { describe, it, expect } from 'vitest'
import { diffPrediction, diffPredictionText, toLines } from './predict-diff'

describe('toLines', () => {
  it('trims and drops blank lines', () => {
    expect(toLines('  A \n\n B \n   \nC')).toEqual(['A', 'B', 'C'])
  })
})

describe('diffPrediction', () => {
  it('reports a perfect match', () => {
    const r = diffPrediction(['A', 'D', 'C', 'B'], ['A', 'D', 'C', 'B'])
    expect(r.allMatch).toBe(true)
    expect(r.firstDivergenceIndex).toBeNull()
    expect(r.matchedCount).toBe(4)
    expect(r.lines.every((l) => l.status === 'match')).toBe(true)
    expect(r.lines.some((l) => l.isFirstDivergence)).toBe(false)
  })

  it('flags the first wrong line as the divergence (classic A D B C mistake)', () => {
    // User predicted timers beat microtasks: A D B C; reality is A D C B.
    const r = diffPrediction(['A', 'D', 'B', 'C'], ['A', 'D', 'C', 'B'])
    expect(r.allMatch).toBe(false)
    expect(r.firstDivergenceIndex).toBe(2)
    expect(r.lines[2].status).toBe('wrong')
    expect(r.lines[2].isFirstDivergence).toBe(true)
    expect(r.lines[2].predicted).toBe('B')
    expect(r.lines[2].actual).toBe('C')
    // line 3 is also wrong but NOT the first divergence
    expect(r.lines[3].status).toBe('wrong')
    expect(r.lines[3].isFirstDivergence).toBe(false)
    expect(r.matchedCount).toBe(2)
  })

  it('marks under-prediction (actual has extra lines)', () => {
    const r = diffPrediction(['A'], ['A', 'B'])
    expect(r.lines[0].status).toBe('match')
    expect(r.lines[1].status).toBe('extra')
    expect(r.lines[1].predicted).toBeNull()
    expect(r.lines[1].actual).toBe('B')
    expect(r.firstDivergenceIndex).toBe(1)
    expect(r.allMatch).toBe(false)
  })

  it('marks over-prediction (predicted lines never emitted)', () => {
    const r = diffPrediction(['A', 'B', 'C'], ['A'])
    expect(r.lines[0].status).toBe('match')
    expect(r.lines[1].status).toBe('missing')
    expect(r.lines[2].status).toBe('missing')
    expect(r.firstDivergenceIndex).toBe(1)
  })

  it('treats empty prediction vs output as all-extra', () => {
    const r = diffPrediction([], ['A', 'B'])
    expect(r.lines.map((l) => l.status)).toEqual(['extra', 'extra'])
    expect(r.firstDivergenceIndex).toBe(0)
    expect(r.matchedCount).toBe(0)
  })

  it('empty vs empty is a (trivial) perfect match', () => {
    const r = diffPrediction([], [])
    expect(r.allMatch).toBe(true)
    expect(r.lines).toHaveLength(0)
  })

  it('only one line is ever flagged isFirstDivergence', () => {
    const r = diffPrediction(['x', 'y', 'z'], ['a', 'b', 'c'])
    expect(r.lines.filter((l) => l.isFirstDivergence)).toHaveLength(1)
    expect(r.firstDivergenceIndex).toBe(0)
  })
})

describe('diffPredictionText', () => {
  it('splits/trims both sides before diffing', () => {
    const r = diffPredictionText(' A \n B ', 'A\nB')
    expect(r.allMatch).toBe(true)
  })
})
