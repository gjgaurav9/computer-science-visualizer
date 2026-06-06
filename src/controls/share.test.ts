import { describe, it, expect } from 'vitest'
import {
  encodeShareState,
  decodeShareState,
  utf8ToBase64,
  base64ToUtf8,
  buildShareUrl,
  parseShareHash,
  type ShareState,
} from './share'

describe('utf8 base64 round-trip', () => {
  const cases = [
    'plain ascii',
    "console.log('Ünîçödé → 🚀');",
    'emoji 😀🔥⚡ and ©℗™',
    '日本語のテキスト',
    '', // empty
  ]
  for (const s of cases) {
    it(`round-trips ${JSON.stringify(s).slice(0, 30)}`, () => {
      expect(base64ToUtf8(utf8ToBase64(s))).toBe(s)
    })
  }

  it('produces url-safe output (no + / =)', () => {
    const encoded = utf8ToBase64('?'.repeat(20) + '😀😀😀')
    expect(encoded).not.toMatch(/[+/=]/)
  })
})

describe('encode/decodeShareState', () => {
  it('round-trips a browser state (no nodeVersion)', () => {
    const state: ShareState = { code: 'log(1)', host: 'browser' }
    const decoded = decodeShareState(encodeShareState(state))
    expect(decoded).toEqual(state)
  })

  it('round-trips a node state with version', () => {
    const state: ShareState = { code: 'process.nextTick(()=>{})', host: 'node', nodeVersion: '10' }
    const decoded = decodeShareState(encodeShareState(state))
    expect(decoded).toEqual(state)
  })

  it('round-trips unicode code', () => {
    const state: ShareState = { code: "console.log('héllo 🌍');", host: 'node', nodeVersion: '18' }
    expect(decodeShareState(encodeShareState(state))).toEqual(state)
  })

  it('returns null on garbage', () => {
    expect(decodeShareState('not%%base64!!')).toBeNull()
    expect(decodeShareState(utf8ToBase64('{"host":"browser"}'))).toBeNull() // missing code
    expect(decodeShareState(utf8ToBase64('{"code":"x","host":"deno"}'))).toBeNull() // bad host
  })

  it('drops an invalid nodeVersion rather than failing', () => {
    const decoded = decodeShareState(utf8ToBase64('{"code":"x","host":"node","nodeVersion":"99"}'))
    expect(decoded).toEqual({ code: 'x', host: 'node' })
  })
})

describe('buildShareUrl / parseShareHash', () => {
  it('builds a #s= url and parses it back', () => {
    const state: ShareState = { code: 'log("z")', host: 'node', nodeVersion: '18' }
    const url = buildShareUrl(state, 'https://runloop.app/')
    expect(url.startsWith('https://runloop.app/#s=')).toBe(true)
    const parsed = parseShareHash(url.slice(url.indexOf('#')))
    expect(parsed).toEqual(state)
  })

  it('parses a raw hash string', () => {
    const state: ShareState = { code: 'a', host: 'browser' }
    const hash = '#s=' + encodeShareState(state)
    expect(parseShareHash(hash)).toEqual(state)
  })

  it('returns null for hashes without the prefix', () => {
    expect(parseShareHash('#nope')).toBeNull()
    expect(parseShareHash('')).toBeNull()
  })
})
