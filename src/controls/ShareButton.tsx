/**
 * Copy-link button (SPEC §7 shareable state). Builds a `#s=<base64>` deep link
 * from the current session and copies it to the clipboard.
 */

import { useCallback, useState } from 'react'
import { Link2, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSessionStore, effectiveHost } from './session-store'
import { buildShareUrl } from './share'

export interface ShareButtonProps {
  className?: string
  /** Override the base URL (tests / SSR). */
  baseUrl?: string
  /** Hook for tests / telemetry — receives the built URL. */
  onShared?: (url: string) => void
}

export function ShareButton({ className, baseUrl, onShared }: ShareButtonProps) {
  const code = useSessionStore((s) => s.code)
  const mode = useSessionStore((s) => s.mode)
  const nodeVersion = useSessionStore((s) => s.nodeVersion)
  const [copied, setCopied] = useState(false)

  const onClick = useCallback(async () => {
    const host = effectiveHost(mode)
    const url = buildShareUrl(
      { code, host, nodeVersion: host === 'node' ? nodeVersion : undefined },
      baseUrl,
    )
    onShared?.(url)
    try {
      await navigator.clipboard?.writeText(url)
    } catch {
      // Clipboard may be unavailable (insecure context / tests) — still update
      // the location hash so the URL itself round-trips.
      if (typeof window !== 'undefined') {
        const hashIdx = url.indexOf('#')
        if (hashIdx !== -1) window.location.hash = url.slice(hashIdx + 1)
      }
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }, [code, mode, nodeVersion, baseUrl, onShared])

  return (
    <Button
      size="sm"
      variant="outline"
      onClick={onClick}
      className={className}
      aria-label="Copy shareable link"
    >
      {copied ? <Check /> : <Link2 />}
      {copied ? 'Copied' : 'Share'}
    </Button>
  )
}

export default ShareButton
