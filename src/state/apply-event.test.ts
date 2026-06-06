import { describe, expect, it } from 'vitest'
import { getMockScenario } from '@/contract/mock-stream'
import { INITIAL_SNAPSHOT, applyEvent, replay } from './apply-event'

const consoleOrder = (events: ReturnType<typeof getMockScenario>['events']) =>
  replay(events, events.length).consoleEntries.map((c) => c.args.join(' '))

describe('applyEvent / replay', () => {
  it('reduces the S1 browser mock to the documented console order A D C B', () => {
    const { events } = getMockScenario('s1-browser')
    expect(consoleOrder(events)).toEqual(['A', 'D', 'C', 'B'])
  })

  it('S2 browser and Node 18 mocks agree (t1 p t2); Node 10 differs (t1 t2 p)', () => {
    expect(consoleOrder(getMockScenario('s2-browser').events)).toEqual(['t1', 'p', 't2'])
    expect(consoleOrder(getMockScenario('s2-node18').events)).toEqual(['t1', 'p', 't2'])
    expect(consoleOrder(getMockScenario('s2-node10').events)).toEqual(['t1', 't2', 'p'])
  })

  it('stack pushes and pops back to empty across a full run', () => {
    const { events } = getMockScenario('s1-browser')
    const final = replay(events, events.length)
    expect(final.stack).toEqual([])
    expect(final.running).toBe(false)
  })

  it('tracks in-flight Web APIs and queue membership mid-stream', () => {
    const { events } = getMockScenario('s1-browser')
    // After the sync script pops: timer fired → task queued, microtask waiting.
    const afterEnqueue = replay(events, events.findIndex((e) => e.t === 'TASK_ENQUEUE') + 1)
    expect(afterEnqueue.webApis).toEqual([]) // WEBAPI_DONE precedes TASK_ENQUEUE
    expect(afterEnqueue.taskQueue).toHaveLength(1)
    expect(afterEnqueue.microtaskQueue).toHaveLength(1)
  })

  it('EVAL_START resets state from a previous run', () => {
    const dirty = {
      ...INITIAL_SNAPSHOT,
      consoleEntries: [{ seq: 1, level: 'log' as const, args: ['stale'], line: 1 }],
    }
    const fresh = applyEvent(dirty, { t: 'EVAL_START', seq: 1 })
    expect(fresh.consoleEntries).toEqual([])
    expect(fresh.running).toBe(true)
  })

  it('LOOP_TICK carries the human "why" caption', () => {
    const s = applyEvent(INITIAL_SNAPSHOT, {
      t: 'LOOP_TICK', seq: 1, phase: 'drain-micro', why: 'stack empty → draining microtasks',
    })
    expect(s.loop).toEqual({ phase: 'drain-micro', why: 'stack empty → draining microtasks' })
  })

  it('PHASE_ENTER tracks the Node libuv phase; RENDER_STEP counts browser render beats', () => {
    const node = replay(getMockScenario('s2-node18').events, Infinity)
    expect(node.nodePhase).toBe('close')
    const browser = replay(getMockScenario('s2-browser').events, Infinity)
    expect(browser.renderCount).toBe(1)
    expect(browser.nodePhase).toBeNull()
  })

  it('replay(events, k) supports step-back: prefix replay equals incremental application', () => {
    const { events } = getMockScenario('s2-node10')
    let incremental = INITIAL_SNAPSHOT
    for (let k = 0; k < events.length; k++) {
      incremental = applyEvent(incremental, events[k])
      expect(replay(events, k + 1)).toEqual(incremental)
    }
  })

  it('mock streams have monotonic 1-based seq', () => {
    for (const id of ['s1-browser', 's2-node10', 'button-demo']) {
      const { events } = getMockScenario(id)
      events.forEach((e, i) => expect(e.seq).toBe(i + 1))
    }
  })
})
