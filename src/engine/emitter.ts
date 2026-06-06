/**
 * Monotonic event emitter (SPEC §8). Assigns `seq` starting at 1 in emission
 * order and accumulates the RuntimeEvent stream the driver returns.
 *
 * Also owns a hard cap on the number of emitted events (SPEC §9 safety): once
 * the cap is hit it records a RUNTIME_ERROR and signals the driver to stop.
 */

import type { RuntimeEvent } from '@/contract/runtime-events'

type Unsequenced<E> = E extends { seq: number } ? Omit<E, 'seq'> : never

export class Emitter {
  private events: RuntimeEvent[] = []
  private seq = 0
  private idCounter = 0
  capped = false
  private maxEvents: number

  constructor(maxEvents = 20000) {
    this.maxEvents = maxEvents
  }

  /** Emit an event, auto-assigning the next monotonic seq. */
  emit(event: Unsequenced<RuntimeEvent>): void {
    if (this.capped) return
    if (this.events.length >= this.maxEvents) {
      this.capped = true
      this.events.push({
        t: 'RUNTIME_ERROR',
        seq: ++this.seq,
        message: `Event cap reached (${this.maxEvents}) — visualization stopped to stay responsive. Try a smaller example.`,
      })
      return
    }
    this.events.push({ ...event, seq: ++this.seq } as RuntimeEvent)
  }

  /** Stable, unique id generator for queue items / frames / web-api entries. */
  nextId(prefix: string): string {
    return `${prefix}${++this.idCounter}`
  }

  all(): RuntimeEvent[] {
    return this.events
  }

  get count(): number {
    return this.events.length
  }
}
