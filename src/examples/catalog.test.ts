/**
 * Catalog guardrails. Runs in the plain `node` test environment.
 *
 * These checks keep the example catalog honest as it grows: stable ids,
 * real teaching text, short animatable snippets, valid verdicts, bug
 * examples that actually name a symptom, declared outputs that aren't empty,
 * and — the important one — a v1-scope lint so no example sneaks in an API
 * outside SPEC §9 (fetch, require, fs, DOM beyond the demo button, etc.).
 */

import { describe, expect, it } from 'vitest'
import type { Verdict } from '@/contract/mock-stream'
import { EXAMPLES, examplesByCategory, getExample } from './catalog'

const VERDICTS: Verdict[] = ['SAME', 'DIFFERS', 'VERSION', 'NODE-ONLY', 'BROWSER-ONLY']
const CATEGORIES = ['scenario', 'bug', 'classic'] as const

/** Patterns banned by SPEC §9 v1 scope. */
const FORBIDDEN: { label: string; re: RegExp }[] = [
  { label: 'fetch(', re: /\bfetch\s*\(/ },
  { label: 'XMLHttpRequest', re: /XMLHttpRequest/ },
  { label: 'require(', re: /\brequire\s*\(/ },
  { label: 'import ', re: /\bimport\b/ },
  { label: 'localStorage', re: /\blocalStorage\b/ },
  { label: 'sessionStorage', re: /\bsessionStorage\b/ },
  { label: 'WebSocket', re: /\bWebSocket\b/ },
  { label: 'eval(', re: /\beval\s*\(/ },
  { label: 'Worker(', re: /\bnew\s+Worker\b/ },
  { label: 'fs.', re: /\bfs\./ },
]

describe('catalog — shape & integrity', () => {
  it('has a healthy spread of examples', () => {
    expect(EXAMPLES.length).toBeGreaterThanOrEqual(10)
  })

  it('every id is unique', () => {
    const ids = EXAMPLES.map((e) => e.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('ids are URL-safe', () => {
    for (const e of EXAMPLES) expect(e.id).toMatch(/^[a-z0-9-]+$/)
  })

  it('getExample round-trips and rejects unknown ids', () => {
    for (const e of EXAMPLES) expect(getExample(e.id)).toBe(e)
    expect(() => getExample('does-not-exist')).toThrow()
  })

  it('covers all six scenarios S1–S6', () => {
    const scenarios = examplesByCategory('scenario')
    expect(scenarios.length).toBe(6)
    for (const n of [1, 2, 3, 4, 5, 6]) {
      expect(scenarios.some((e) => e.id.startsWith(`s${n}-`))).toBe(true)
    }
  })

  it('includes the classic button demo', () => {
    const classics = examplesByCategory('classic')
    expect(classics.some((e) => e.id === 'classic-button')).toBe(true)
  })

  it('has at least four bug-connected examples (SPEC §1.4)', () => {
    expect(examplesByCategory('bug').length).toBeGreaterThanOrEqual(4)
  })
})

describe.each(EXAMPLES.map((e) => [e.id, e] as const))('example: %s', (_id, e) => {
  it('has non-empty title, blurb, explanation, and code', () => {
    expect(e.title.trim().length).toBeGreaterThan(0)
    expect(e.blurb.trim().length).toBeGreaterThan(0)
    expect(e.explanation.trim().length).toBeGreaterThan(40)
    expect(e.code.trim().length).toBeGreaterThan(0)
  })

  it('code is short enough to animate (≤ 20 non-empty lines)', () => {
    const lines = e.code.split('\n').filter((l) => l.trim().length > 0)
    expect(lines.length).toBeLessThanOrEqual(20)
  })

  it('verdict and category are in their enums', () => {
    expect(VERDICTS).toContain(e.verdict)
    expect(CATEGORIES).toContain(e.category)
  })

  it('defaultHost is browser or node', () => {
    expect(['browser', 'node']).toContain(e.defaultHost)
  })

  it('stays within v1 scope (no banned APIs)', () => {
    for (const { label, re } of FORBIDDEN) {
      expect(re.test(e.code), `${e.id} must not use ${label}`).toBe(false)
    }
  })

  it('bug examples name a real symptom', () => {
    if (e.category === 'bug') {
      expect(e.symptom?.trim().length ?? 0).toBeGreaterThan(0)
    }
  })

  it('declared expectedOutput arrays are non-empty', () => {
    if (!e.expectedOutput) return
    for (const [runtime, out] of Object.entries(e.expectedOutput)) {
      expect(Array.isArray(out), `${e.id}.${runtime} should be an array`).toBe(true)
      expect((out as string[]).length, `${e.id}.${runtime} should be non-empty`).toBeGreaterThan(0)
    }
  })

  it('version-sensitive examples expose differing Node columns', () => {
    if (e.nodeVersionSensitive) {
      const { node10, node18 } = e.expectedOutput ?? {}
      expect(node10).toBeDefined()
      expect(node18).toBeDefined()
      expect(node10).not.toEqual(node18)
    }
  })
})

describe('catalog — DOM usage is confined to the demo button', () => {
  it('only classic-button touches document / addEventListener', () => {
    for (const e of EXAMPLES) {
      const touchesDom = /\bdocument\b|addEventListener/.test(e.code)
      if (touchesDom) expect(e.id).toBe('classic-button')
    }
  })
})
