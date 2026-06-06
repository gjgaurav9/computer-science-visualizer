/**
 * Per-kind iconography for in-flight Web-API items (SPEC.md §7).
 * The kind set is frozen by the contract's WebApiItem.kind.
 */

import { Timer, Repeat, MousePointerClick, Globe, Frame } from 'lucide-react'
import type { WebApiItem } from '@/state/apply-event'

const KIND_ICON: Record<WebApiItem['kind'], typeof Timer> = {
  timeout: Timer,
  interval: Repeat,
  event: MousePointerClick,
  fetch: Globe,
  raf: Frame,
}

const KIND_LABEL: Record<WebApiItem['kind'], string> = {
  timeout: 'setTimeout',
  interval: 'setInterval',
  event: 'event listener',
  fetch: 'fetch',
  raf: 'requestAnimationFrame',
}

export function WebApiKindIcon({ kind, className }: { kind: WebApiItem['kind']; className?: string }) {
  const Icon = KIND_ICON[kind]
  return <Icon className={className} aria-hidden="true" />
}

export function webApiKindLabel(kind: WebApiItem['kind']): string {
  return KIND_LABEL[kind]
}
