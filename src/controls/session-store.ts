/**
 * UI-session Zustand store — the single source of truth for everything the
 * user is *configuring* (as opposed to `useVizStore`, which holds the
 * event-stream playback state).
 *
 * Owned by Agent C (controls). Exported so Phase-2 integration can read it to
 * build the `ControlMsg{type:'run'}` sent to the engine worker:
 *
 *   { type: 'run', code, host, nodeVersion, mode, speed }
 *
 * `mode: 'side-by-side'` is a UI-only concept (SPEC §7) — Phase 2 maps it to
 * two engine runs (browser + node) and diffs the streams. The contract's
 * `ControlMsg.host` is only 'browser' | 'node', so the integration layer is
 * responsible for splitting side-by-side into two runs.
 */

import { create } from 'zustand'

export type Host = 'browser' | 'node'
export type ViewMode = 'browser' | 'node' | 'side-by-side'
/** Matches ControlMsg.nodeVersion in the frozen contract. */
export type NodeVersion = '10' | '18'
/** Playback speed multipliers offered in the UI (SPEC §7: 0.5×–4×). */
export type Speed = 0.5 | 1 | 2 | 4

export interface SessionState {
  code: string
  /** Selected view (browser / node / side-by-side). */
  mode: ViewMode
  /** Node version flag — only meaningful for node / side-by-side. */
  nodeVersion: NodeVersion
  /** Auto-play speed multiplier. */
  speed: Speed
  /** Optional user prediction of console output (one line per expected log). */
  predictionText: string

  setCode: (code: string) => void
  setMode: (mode: ViewMode) => void
  setNodeVersion: (v: NodeVersion) => void
  setSpeed: (s: Speed) => void
  setPredictionText: (t: string) => void
  /** Load a scenario's code + host + version in one shot (gallery click). */
  loadScenario: (s: { code: string; host: Host; nodeVersion?: NodeVersion }) => void
  reset: () => void
}

export const DEFAULT_CODE = `console.log('A');
setTimeout(() => console.log('B'), 0);
Promise.resolve().then(() => console.log('C'));
console.log('D');`

const INITIAL: Pick<SessionState, 'code' | 'mode' | 'nodeVersion' | 'speed' | 'predictionText'> = {
  code: DEFAULT_CODE,
  mode: 'browser',
  nodeVersion: '18',
  speed: 1,
  predictionText: '',
}

/**
 * The concrete `host` to send to the engine for the primary column. For
 * side-by-side the integration layer also runs the other host; here we report
 * the "node-ish" host when node is involved so callers have a sensible single
 * value.
 */
export function effectiveHost(mode: ViewMode): Host {
  return mode === 'browser' ? 'browser' : 'node'
}

export const useSessionStore = create<SessionState>()((set) => ({
  ...INITIAL,
  setCode: (code) => set({ code }),
  setMode: (mode) => set({ mode }),
  setNodeVersion: (nodeVersion) => set({ nodeVersion }),
  setSpeed: (speed) => set({ speed }),
  setPredictionText: (predictionText) => set({ predictionText }),
  loadScenario: ({ code, host, nodeVersion }) =>
    set({
      code,
      mode: host === 'node' ? 'node' : 'browser',
      ...(nodeVersion ? { nodeVersion } : {}),
    }),
  reset: () => set({ ...INITIAL }),
}))
