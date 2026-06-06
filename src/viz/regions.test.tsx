// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup, within } from '@testing-library/react'
import { getMockScenario } from '@/contract/mock-stream'
import { replay, INITIAL_SNAPSHOT, type RuntimeSnapshot } from '@/state/apply-event'
import { CallStack } from './CallStack'
import { WebApis } from './WebApis'
import { TaskQueue, MicrotaskQueue, NextTickQueue } from './Queues'
import { Console } from './Console'
import { EventLoopIndicator } from './EventLoopIndicator'
import { PhaseRing } from './PhaseRing'
import { RuntimeView } from './RuntimeView'

afterEach(cleanup)

/** Replay a mock scenario to the cursor that yields the richest snapshot. */
function snapAt(id: string, cursor: number): RuntimeSnapshot {
  return replay(getMockScenario(id).events, cursor)
}

describe('CallStack', () => {
  it('renders frames with the top (last-pushed) frame visually first', () => {
    const snapshot: RuntimeSnapshot = {
      ...INITIAL_SNAPSHOT,
      stack: [
        { id: 'a', name: '(script)', line: 1 },
        { id: 'b', name: 'inner', line: 3 },
      ],
    }
    render(<CallStack snapshot={snapshot} />)
    const tokens = screen.getAllByText(/script|inner/).map((el) => el.closest('[data-token-id]')!)
    // First rendered token is the top of the stack ('inner', last pushed).
    const ordered = screen.getByLabelText('Call stack').querySelectorAll('[data-token-id]')
    expect(ordered[0].getAttribute('data-token-id')).toBe('b')
    expect(ordered[1].getAttribute('data-token-id')).toBe('a')
    expect(tokens.length).toBe(2)
  })

  it('shows a designed empty state', () => {
    render(<CallStack snapshot={INITIAL_SNAPSHOT} />)
    expect(screen.getByText('stack empty')).toBeTruthy()
  })
})

describe('WebApis', () => {
  it('renders in-flight items with delay meta', () => {
    const snapshot: RuntimeSnapshot = {
      ...INITIAL_SNAPSHOT,
      webApis: [{ id: 'w1', kind: 'timeout', label: 'setTimeout · 0ms', line: 2, delayMs: 0 }],
    }
    render(<WebApis snapshot={snapshot} />)
    const region = screen.getByLabelText('Web APIs')
    expect(within(region).getByText('setTimeout · 0ms')).toBeTruthy()
    expect(within(region).getByText('0ms')).toBeTruthy()
    expect(region.querySelector('[data-token-id="w1"]')).toBeTruthy()
  })
})

describe('Queues', () => {
  it('TaskQueue uses the macrotask lane and marks the front item "next"', () => {
    const snapshot: RuntimeSnapshot = {
      ...INITIAL_SNAPSHOT,
      taskQueue: [
        { id: 't1', label: 'task one' },
        { id: 't2', label: 'task two' },
      ],
    }
    render(<TaskQueue snapshot={snapshot} />)
    const region = screen.getByLabelText('Task queue (macrotasks)')
    const tokens = region.querySelectorAll('[data-token-id]')
    expect(tokens[0].getAttribute('data-lane')).toBe('macrotask')
    expect(within(region).getByText('next')).toBeTruthy()
  })

  it('MicrotaskQueue uses the microtask lane', () => {
    const snapshot: RuntimeSnapshot = {
      ...INITIAL_SNAPSHOT,
      microtaskQueue: [{ id: 'm1', label: '.then' }],
    }
    render(<MicrotaskQueue snapshot={snapshot} />)
    const token = screen.getByLabelText('Microtask queue').querySelector('[data-token-id="m1"]')
    expect(token?.getAttribute('data-lane')).toBe('microtask')
  })

  it('NextTickQueue uses the nextTick lane and shows the jump-the-line hint', () => {
    const snapshot: RuntimeSnapshot = {
      ...INITIAL_SNAPSHOT,
      nextTickQueue: [{ id: 'n1', label: 'process.nextTick cb' }],
    }
    render(<NextTickQueue snapshot={snapshot} />)
    const region = screen.getByLabelText('nextTick queue')
    expect(region.querySelector('[data-token-id="n1"]')?.getAttribute('data-lane')).toBe('nextTick')
    expect(within(region).getByText(/jumps the line/i)).toBeTruthy()
  })
})

describe('Console', () => {
  it('styles entries per level', () => {
    const snapshot: RuntimeSnapshot = {
      ...INITIAL_SNAPSHOT,
      consoleEntries: [
        { seq: 1, level: 'log', args: ['hi'], line: 1 },
        { seq: 2, level: 'warn', args: ['careful'], line: 2 },
        { seq: 3, level: 'error', args: ['boom'], line: 3 },
      ],
    }
    render(<Console snapshot={snapshot} />)
    const region = screen.getByLabelText('Console')
    const log = region.querySelector('[data-level="log"]')!
    const warn = region.querySelector('[data-level="warn"]')!
    const err = region.querySelector('[data-level="error"]')!
    expect(log.className).toContain('text-foreground')
    expect(warn.className).toMatch(/amber/)
    expect(err.className).toMatch(/red/)
  })
})

describe('EventLoopIndicator', () => {
  it('renders the live why caption', () => {
    const snapshot: RuntimeSnapshot = {
      ...INITIAL_SNAPSHOT,
      loop: { phase: 'drain-micro', why: 'microtasks ALWAYS run before the next task' },
    }
    render(<EventLoopIndicator snapshot={snapshot} />)
    expect(screen.getByText(/microtasks ALWAYS run/)).toBeTruthy()
    expect(screen.getByText(/Draining microtasks/i)).toBeTruthy()
  })
})

describe('PhaseRing', () => {
  it('highlights the active node phase label', () => {
    render(<PhaseRing nodePhase="check" />)
    const ring = screen.getByLabelText('libuv phase ring')
    const checkLabel = ring.querySelector('[data-phase="check"]')!
    const pollLabel = ring.querySelector('[data-phase="poll"]')!
    expect(checkLabel.getAttribute('data-active')).toBe('true')
    expect(pollLabel.getAttribute('data-active')).toBe('false')
  })
})

describe('RuntimeView host differences', () => {
  it('renders the nextTick queue only for the node host', () => {
    const snapshot = snapAt('s1-node', getMockScenario('s1-node').events.length)
    const { rerender } = render(<RuntimeView snapshot={snapshot} host={{ host: 'node', nodeVersion: '18' }} />)
    expect(screen.queryByLabelText('nextTick queue')).toBeTruthy()
    expect(screen.queryByLabelText('libuv phase ring')).toBeTruthy()

    rerender(<RuntimeView snapshot={snapshot} host={{ host: 'browser' }} />)
    expect(screen.queryByLabelText('nextTick queue')).toBeNull()
    expect(screen.queryByLabelText('libuv phase ring')).toBeNull()
    // Browser-only beats present instead.
    expect(screen.getByLabelText(/Render step/)).toBeTruthy()
  })

  it('replays a mock scenario into the right regions', () => {
    // S1 browser, partway: after console A logged.
    const events = getMockScenario('s1-browser').events
    const snapshot = replay(events, 4) // through CONSOLE 'A'
    render(<RuntimeView snapshot={snapshot} host={{ host: 'browser' }} />)
    expect(within(screen.getByLabelText('Console')).getByText('A')).toBeTruthy()
    expect(within(screen.getByLabelText('Call stack')).getByText('(script)')).toBeTruthy()
  })
})
