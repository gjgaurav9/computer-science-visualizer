// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { useSessionStore, effectiveHost } from './session-store'
import { RuntimeSelector } from './RuntimeSelector'

beforeEach(() => useSessionStore.getState().reset())
afterEach(cleanup)

describe('session-store', () => {
  it('starts in browser / Node18 / 1× with default code', () => {
    const s = useSessionStore.getState()
    expect(s.mode).toBe('browser')
    expect(s.nodeVersion).toBe('18')
    expect(s.speed).toBe(1)
    expect(s.code.length).toBeGreaterThan(0)
  })

  it('loadScenario sets code + maps host to a view mode + version', () => {
    useSessionStore.getState().loadScenario({ code: 'x', host: 'node', nodeVersion: '10' })
    const s = useSessionStore.getState()
    expect(s.code).toBe('x')
    expect(s.mode).toBe('node')
    expect(s.nodeVersion).toBe('10')
  })

  it('effectiveHost maps side-by-side to node', () => {
    expect(effectiveHost('browser')).toBe('browser')
    expect(effectiveHost('node')).toBe('node')
    expect(effectiveHost('side-by-side')).toBe('node')
  })
})

describe('RuntimeSelector', () => {
  it('switches mode on click', () => {
    render(<RuntimeSelector />)
    fireEvent.click(screen.getByRole('radio', { name: /Node$/ }))
    expect(useSessionStore.getState().mode).toBe('node')
    fireEvent.click(screen.getByRole('radio', { name: /Side-by-side/ }))
    expect(useSessionStore.getState().mode).toBe('side-by-side')
  })

  it('disables the version toggle in browser mode, enables it for node', () => {
    render(<RuntimeSelector />)
    const v10 = screen.getByRole('radio', { name: 'Node 10' }) as HTMLButtonElement
    expect(v10.disabled).toBe(true)

    fireEvent.click(screen.getByRole('radio', { name: /Node$/ }))
    expect((screen.getByRole('radio', { name: 'Node 10' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('changes node version when enabled', () => {
    useSessionStore.getState().setMode('node')
    render(<RuntimeSelector />)
    fireEvent.click(screen.getByRole('radio', { name: 'Node 10' }))
    expect(useSessionStore.getState().nodeVersion).toBe('10')
  })
})
