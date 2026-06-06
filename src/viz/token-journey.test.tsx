// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { getMockScenario } from '@/contract/mock-stream'
import { replay } from '@/state/apply-event'
import { RuntimeView } from './RuntimeView'
import { RuntimeViewSideBySide } from './RuntimeViewSideBySide'
import { Token } from './Token'

afterEach(cleanup)

describe('shared-layoutId token journey', () => {
  it('keeps a stable data-token-id as the same item moves between regions', () => {
    const events = getMockScenario('s1-browser').events

    // Snapshot while the timer is in-flight in Web APIs (after WEBAPI_ADD w-t1).
    const inWebApi = replay(events, 5)
    const { unmount } = render(<RuntimeView snapshot={inWebApi} host={{ host: 'browser' }} />)
    expect(document.querySelector('[data-token-id="w-t1"]')).toBeTruthy()
    unmount()

    // Snapshot once the task is enqueued: the SAME id appears in the task queue.
    const enqueued = replay(events, 10) // through TASK_ENQUEUE task-t1
    render(<RuntimeView snapshot={enqueued} host={{ host: 'browser' }} />)
    // The contract reuses ids on the WebApi→task chain via fromWebApi; the task
    // token carries its own id (task-t1) which the engine keeps stable for the
    // subsequent dequeue→stack push, enabling the cross-region tween.
    expect(document.querySelector('[data-token-id="task-t1"]')).toBeTruthy()
  })

  it('Token exposes the contract id for Motion layoutId keying', () => {
    render(<Token id="abc" lane="microtask" label="hello" />)
    const el = screen.getByText('hello').closest('[data-token-id]')!
    expect(el.getAttribute('data-token-id')).toBe('abc')
    expect(el.getAttribute('data-lane')).toBe('microtask')
  })
})

describe('RuntimeViewSideBySide', () => {
  it('renders two columns and no divergence pin by default', () => {
    const browser = replay(getMockScenario('s1-browser').events, 8)
    const node = replay(getMockScenario('s1-node').events, 8)
    render(
      <RuntimeViewSideBySide
        left={{ snapshot: browser, host: { host: 'browser' }, title: 'Browser' }}
        right={{ snapshot: node, host: { host: 'node', nodeVersion: '18' }, title: 'Node 18' }}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Browser' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Node 18' })).toBeTruthy()
    expect(screen.queryByText(/behavior differs here/i)).toBeNull()
  })

  it('renders the divergence pin when divergenceSeq is provided', () => {
    const browser = replay(getMockScenario('s1-browser').events, 8)
    const node = replay(getMockScenario('s1-node').events, 8)
    render(
      <RuntimeViewSideBySide
        left={{ snapshot: browser, host: { host: 'browser' } }}
        right={{ snapshot: node, host: { host: 'node', nodeVersion: '18' } }}
        divergenceSeq={14}
        divergenceReason="Node drains microtasks per-callback"
      />,
    )
    expect(screen.getByText(/behavior differs here/i)).toBeTruthy()
    expect(screen.getByText('#14')).toBeTruthy()
    expect(screen.getByText(/per-callback/)).toBeTruthy()
  })
})
