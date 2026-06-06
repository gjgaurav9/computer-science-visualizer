// @vitest-environment jsdom
import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { useVizStore } from '@/state/store'
import { useSessionStore } from './session-store'
import { getMockScenario } from '@/contract/mock-stream'
import { PlaybackControls } from './PlaybackControls'

const events = getMockScenario('s1-browser').events

beforeEach(() => {
  useVizStore.getState().reset()
  useSessionStore.getState().reset()
})
afterEach(cleanup)

function loadStream() {
  useVizStore.getState().loadEvents(events)
}

describe('PlaybackControls — button disabling at boundaries', () => {
  it('disables step-back and reset at cursor 0; step-forward enabled', () => {
    loadStream()
    render(<PlaybackControls />)
    expect(screen.getByLabelText('Step back').hasAttribute('disabled')).toBe(true)
    expect(screen.getByLabelText('Reset to start').hasAttribute('disabled')).toBe(true)
    expect(screen.getByLabelText('Step forward').hasAttribute('disabled')).toBe(false)
  })

  it('disables step-forward and jump-to-end at the end of the stream', () => {
    loadStream()
    useVizStore.getState().toEnd()
    render(<PlaybackControls />)
    expect(screen.getByLabelText('Step forward').hasAttribute('disabled')).toBe(true)
    expect(screen.getByLabelText('Jump to end').hasAttribute('disabled')).toBe(true)
    expect(screen.getByLabelText('Step back').hasAttribute('disabled')).toBe(false)
  })

  it('disables everything when no stream is loaded', () => {
    render(<PlaybackControls />)
    expect(screen.getByLabelText('Run').hasAttribute('disabled')).toBe(true)
    expect(screen.getByLabelText('Step forward').hasAttribute('disabled')).toBe(true)
  })
})

describe('PlaybackControls — step buttons drive the cursor', () => {
  it('advances and rewinds the viz cursor', () => {
    loadStream()
    render(<PlaybackControls />)
    fireEvent.click(screen.getByLabelText('Step forward'))
    expect(useVizStore.getState().cursor).toBe(1)
    fireEvent.click(screen.getByLabelText('Step forward'))
    expect(useVizStore.getState().cursor).toBe(2)
    fireEvent.click(screen.getByLabelText('Step back'))
    expect(useVizStore.getState().cursor).toBe(1)
  })

  it('jump-to-end moves cursor to events.length, reset moves to 0', () => {
    loadStream()
    render(<PlaybackControls />)
    fireEvent.click(screen.getByLabelText('Jump to end'))
    expect(useVizStore.getState().cursor).toBe(events.length)
    fireEvent.click(screen.getByLabelText('Reset'))
    expect(useVizStore.getState().cursor).toBe(0)
  })
})

describe('PlaybackControls — scrubber math', () => {
  it('seeks to the scrubbed value and clamps to range', () => {
    loadStream()
    render(<PlaybackControls />)
    const scrubber = screen.getByLabelText('Timeline scrubber') as HTMLInputElement
    expect(scrubber.max).toBe(String(events.length))
    fireEvent.change(scrubber, { target: { value: '5' } })
    expect(useVizStore.getState().cursor).toBe(5)
    // store clamps an over-range seek
    fireEvent.change(scrubber, { target: { value: String(events.length + 99) } })
    expect(useVizStore.getState().cursor).toBe(events.length)
  })
})

describe('PlaybackControls — keyboard', () => {
  function group() {
    return screen.getByRole('group', { name: 'Playback controls' })
  }

  it('ArrowRight steps forward, ArrowLeft steps back', () => {
    loadStream()
    render(<PlaybackControls />)
    fireEvent.keyDown(group(), { key: 'ArrowRight' })
    expect(useVizStore.getState().cursor).toBe(1)
    fireEvent.keyDown(group(), { key: 'ArrowRight' })
    fireEvent.keyDown(group(), { key: 'ArrowLeft' })
    expect(useVizStore.getState().cursor).toBe(1)
  })

  it('Home jumps to 0, End jumps to the end', () => {
    loadStream()
    useVizStore.getState().seek(3)
    render(<PlaybackControls />)
    fireEvent.keyDown(group(), { key: 'End' })
    expect(useVizStore.getState().cursor).toBe(events.length)
    fireEvent.keyDown(group(), { key: 'Home' })
    expect(useVizStore.getState().cursor).toBe(0)
  })

  it('does not step past the boundaries', () => {
    loadStream()
    render(<PlaybackControls />)
    // already at 0 — ArrowLeft should be a no-op
    fireEvent.keyDown(group(), { key: 'ArrowLeft' })
    expect(useVizStore.getState().cursor).toBe(0)
  })
})

describe('PlaybackControls — speed selector', () => {
  it('updates the session store speed', () => {
    loadStream()
    render(<PlaybackControls />)
    fireEvent.click(screen.getByRole('radio', { name: '4×' }))
    expect(useSessionStore.getState().speed).toBe(4)
    fireEvent.click(screen.getByRole('radio', { name: '0.5×' }))
    expect(useSessionStore.getState().speed).toBe(0.5)
  })
})
