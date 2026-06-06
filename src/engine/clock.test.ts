/** Unit tests for the virtual clock (Agent A internals). */

import { describe, expect, it, vi } from 'vitest'
import { VirtualClock } from './clock'

const mk = (id: string, due: number) => ({
  id,
  due,
  requestedDelay: due,
  effectiveDelay: due,
  line: 1,
  kind: 'timeout' as const,
  run: vi.fn(),
})

describe('VirtualClock', () => {
  it('orders by due time, FIFO on ties', () => {
    const c = new VirtualClock()
    c.add(mk('a', 10))
    c.add(mk('b', 5))
    c.add(mk('c', 5)) // tie with b → b first (inserted earlier)
    expect(c.earliest()?.id).toBe('b')
  })

  it('advances virtual time to the next deadline (no wall-clock wait)', () => {
    const c = new VirtualClock()
    c.add(mk('a', 5000))
    expect(c.now).toBe(0)
    c.advanceToNext()
    expect(c.now).toBe(5000)
  })

  it('dueNow returns timers at or before now in fire order', () => {
    const c = new VirtualClock()
    c.add(mk('a', 10))
    c.add(mk('b', 3))
    c.now = 10
    expect(c.dueNow().map((t) => t.id)).toEqual(['b', 'a'])
  })

  it('clear removes a timer', () => {
    const c = new VirtualClock()
    c.add(mk('a', 1))
    c.clear('a')
    expect(c.has('a')).toBe(false)
    expect(c.advanceToNext()).toBe(false)
  })

  it('rearm reschedules an interval by its period', () => {
    const c = new VirtualClock()
    const t = c.add({ ...mk('i', 5), intervalMs: 5 })
    c.now = 5
    c.rearm(t)
    expect(t.due).toBe(10)
    expect(c.has('i')).toBe(true)
  })
})
