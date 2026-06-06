/**
 * Unit tests for the observability instrumentation (Agent A internals).
 * Instrumentation must NOT change semantics — these tests assert it parses,
 * injects the hidden hooks, and that the resulting code still runs to the same
 * console output through the real engine.
 */

import { describe, expect, it } from 'vitest'
import { instrument, InstrumentError } from './instrument'
import { runProgram } from './index'

const logs = (events: Awaited<ReturnType<typeof runProgram>>) =>
  events.filter((e) => e.t === 'CONSOLE').map((e) => e.args.join(' '))

describe('instrument()', () => {
  it('injects push/pop around a function body and line markers', () => {
    const { code, names } = instrument(`function f() { return 1; }\nf();`)
    expect(code).toContain('__rl_push')
    expect(code).toContain('__rl_pop')
    expect(code).toContain('__rl_line')
    expect([...names.values()]).toContain('f')
  })

  it('handles expression-bodied arrows without changing the value', async () => {
    const events = await runProgram(
      `const sq = (x) => x * x;\nconsole.log(sq(5));`,
      { host: 'browser' },
    )
    expect(logs(events)).toEqual(['25'])
  })

  it('pop fires even when a function throws (try/finally unwinding)', async () => {
    const events = await runProgram(
      `function boom() { throw new Error('x'); }
try { boom(); } catch (e) { console.log('caught'); }`,
      { host: 'browser' },
    )
    expect(logs(events)).toEqual(['caught'])
    // Stack must be balanced: equal pushes and pops.
    const pushes = events.filter((e) => e.t === 'STACK_PUSH').length
    const pops = events.filter((e) => e.t === 'STACK_POP').length
    expect(pushes).toBe(pops)
  })

  it('throws InstrumentError on a syntax error', () => {
    expect(() => instrument('function (')).toThrow(InstrumentError)
  })

  it('names methods and assigned function expressions', () => {
    const { names } = instrument(
      `const obj = { greet() {} };\nconst h = function named() {};`,
    )
    const values = [...names.values()]
    expect(values).toContain('greet')
    expect(values).toContain('named')
  })
})

describe('stack frames through the engine', () => {
  it('emits a (script) frame plus nested function frames in order', async () => {
    const events = await runProgram(
      `function outer() { inner(); }
function inner() { console.log('hi'); }
outer();`,
      { host: 'browser' },
    )
    const frames = events
      .filter((e) => e.t === 'STACK_PUSH')
      .map((e) => (e as Extract<(typeof events)[number], { t: 'STACK_PUSH' }>).name)
    expect(frames[0]).toBe('(script)')
    expect(frames).toContain('outer')
    expect(frames).toContain('inner')
  })
})
