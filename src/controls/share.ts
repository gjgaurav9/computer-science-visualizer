/**
 * Shareable state (SPEC §7): encode { code, host, nodeVersion } into the URL
 * hash as base64 so a deep link round-trips.
 *
 * SPEC says base64 with no extra dependency, so we use the built-in
 * `btoa`/`atob`. Those are Latin1-only, which breaks on unicode source (emoji,
 * non-ASCII identifiers/strings). The standard fix is the
 * `encodeURIComponent` → `%`-escape → bytes dance, applied symmetrically on
 * decode. We additionally use URL-safe base64 (+/ → -_ , strip '=') so the
 * value is clean inside a URL hash.
 */

import type { Host, NodeVersion } from './session-store'

export interface ShareState {
  code: string
  host: Host
  nodeVersion?: NodeVersion
}

const HASH_PREFIX = '#s='

// ── unicode-safe base64 (url-safe variant) ──

export function utf8ToBase64(str: string): string {
  // encodeURIComponent yields %XX for every non-ASCII byte; unescape maps each
  // back to a single Latin1 char so btoa sees a valid byte string.
  const bytes = encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, (_, h) =>
    String.fromCharCode(parseInt(h, 16)),
  )
  return btoa(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function base64ToUtf8(b64: string): string {
  let s = b64.replace(/-/g, '+').replace(/_/g, '/')
  // Re-pad to a multiple of 4 for atob.
  while (s.length % 4 !== 0) s += '='
  const bytes = atob(s)
  // Reverse the Latin1→percent mapping, then decodeURIComponent.
  let percent = ''
  for (let i = 0; i < bytes.length; i++) {
    percent += '%' + ('00' + bytes.charCodeAt(i).toString(16)).slice(-2)
  }
  return decodeURIComponent(percent)
}

/** Encode share state to the value that lives after `#s=`. */
export function encodeShareState(state: ShareState): string {
  const payload: ShareState = { code: state.code, host: state.host }
  if (state.nodeVersion) payload.nodeVersion = state.nodeVersion
  return utf8ToBase64(JSON.stringify(payload))
}

/** Decode a `#s=` value back to share state, or null if invalid. */
export function decodeShareState(encoded: string): ShareState | null {
  try {
    const raw = base64ToUtf8(encoded)
    const obj = JSON.parse(raw) as Partial<ShareState>
    if (typeof obj.code !== 'string') return null
    if (obj.host !== 'browser' && obj.host !== 'node') return null
    const out: ShareState = { code: obj.code, host: obj.host }
    if (obj.nodeVersion === '10' || obj.nodeVersion === '18') {
      out.nodeVersion = obj.nodeVersion
    }
    return out
  } catch {
    return null
  }
}

/** Build a full shareable URL from a base href (defaults to current location). */
export function buildShareUrl(state: ShareState, base?: string): string {
  const origin =
    base ??
    (typeof window !== 'undefined'
      ? window.location.href.split('#')[0]
      : 'https://runloop.app/')
  return `${origin}${HASH_PREFIX}${encodeShareState(state)}`
}

/** Parse share state out of a hash string (e.g. `window.location.hash`). */
export function parseShareHash(hash: string): ShareState | null {
  if (!hash) return null
  const idx = hash.indexOf(HASH_PREFIX)
  if (idx === -1) return null
  const value = hash.slice(idx + HASH_PREFIX.length)
  return value ? decodeShareState(value) : null
}
