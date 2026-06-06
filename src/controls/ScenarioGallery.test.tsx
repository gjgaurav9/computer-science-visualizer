// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import { ScenarioGallery, VerdictBadge, type GalleryScenario } from './ScenarioGallery'

afterEach(cleanup)

const SCENARIOS: GalleryScenario[] = [
  { id: 'a', title: 'Same in both', verdict: 'SAME', host: 'browser', code: '1' },
  { id: 'b', title: 'Version differs', verdict: 'VERSION', host: 'node', nodeVersion: '18', code: '2' },
  { id: 'c', title: 'Node only', verdict: 'NODE-ONLY', host: 'node', code: '3' },
]

describe('VerdictBadge', () => {
  it('renders the verdict text with a data-verdict attribute and color class', () => {
    const { container } = render(<VerdictBadge verdict="DIFFERS" />)
    const badge = container.querySelector('[data-verdict="DIFFERS"]')
    expect(badge).not.toBeNull()
    expect(badge?.textContent).toBe('DIFFERS')
    expect(badge?.className).toMatch(/red/)
  })

  it('color-codes each verdict distinctly', () => {
    const verdicts = ['SAME', 'DIFFERS', 'VERSION', 'NODE-ONLY', 'BROWSER-ONLY'] as const
    const classes = verdicts.map((v) => {
      const { container } = render(<VerdictBadge verdict={v} />)
      const cls = container.querySelector(`[data-verdict="${v}"]`)!.className
      cleanup()
      return cls.split(' ').find((c) => /emerald|red|amber|violet|sky/.test(c))
    })
    // every verdict resolves to a color token, and they aren't all identical
    expect(classes.every(Boolean)).toBe(true)
    expect(new Set(classes).size).toBe(verdicts.length)
  })
})

describe('ScenarioGallery', () => {
  it('renders one card per scenario with title, host and verdict', () => {
    render(<ScenarioGallery scenarios={SCENARIOS} onSelect={() => {}} />)
    expect(screen.getByText('Same in both')).toBeTruthy()
    expect(screen.getByText('Version differs')).toBeTruthy()
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    // node version shown for scenario b
    expect(screen.getByText(/v18/)).toBeTruthy()
  })

  it('fires onSelect with the scenario on click', () => {
    const onSelect = vi.fn()
    render(<ScenarioGallery scenarios={SCENARIOS} onSelect={onSelect} />)
    fireEvent.click(screen.getByText('Node only'))
    expect(onSelect).toHaveBeenCalledTimes(1)
    expect(onSelect.mock.calls[0][0].id).toBe('c')
  })

  it('fires onSelect on Enter / Space for keyboard users', () => {
    const onSelect = vi.fn()
    render(<ScenarioGallery scenarios={SCENARIOS} onSelect={onSelect} />)
    const card = screen.getByText('Same in both').closest('[role="listitem"]')!
    fireEvent.keyDown(card, { key: 'Enter' })
    fireEvent.keyDown(card, { key: ' ' })
    expect(onSelect).toHaveBeenCalledTimes(2)
  })

  it('marks the selected card aria-pressed', () => {
    render(<ScenarioGallery scenarios={SCENARIOS} selectedId="b" onSelect={() => {}} />)
    const selected = screen.getByText('Version differs').closest('[role="listitem"]')!
    expect(selected.getAttribute('aria-pressed')).toBe('true')
    const other = screen.getByText('Same in both').closest('[role="listitem"]')!
    expect(other.getAttribute('aria-pressed')).toBe('false')
  })

  it('shows an optional blurb when provided', () => {
    render(
      <ScenarioGallery
        scenarios={[{ ...SCENARIOS[0], blurb: 'microtask beats macrotask' }]}
        onSelect={() => {}}
      />,
    )
    const card = screen.getByRole('listitem')
    expect(within(card).getByText('microtask beats macrotask')).toBeTruthy()
  })
})
