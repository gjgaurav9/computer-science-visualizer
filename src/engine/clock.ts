/**
 * Virtual clock (SPEC §4.5). Timers run on virtual time; when nothing is
 * runnable the driver advances the clock to the next due deadline. A
 * setTimeout(fn, 5000) therefore costs zero wall-clock time.
 *
 * Timer ordering rule (matches both hosts): due time ascending, ties broken by
 * insertion order (the `seq` field) so equal-delay timers fire FIFO — exactly
 * what real engines do for same-deadline timers.
 */

export interface VirtualTimer {
  id: string
  /** Virtual-time deadline (ms) at which the callback becomes runnable. */
  due: number
  /** Original requested delay, before any clamping. */
  requestedDelay: number
  /** Effective delay actually applied (after browser clamp). */
  effectiveDelay: number
  /** Insertion order, for stable FIFO among equal deadlines. */
  seq: number
  /** interval period in ms, if this is setInterval; undefined for setTimeout. */
  intervalMs?: number
  /** Opaque callback handle the host invokes. */
  run: () => void
  /** Source line for editor highlight. */
  line: number
  kind: 'timeout' | 'interval'
}

export class VirtualClock {
  now = 0
  private timers = new Map<string, VirtualTimer>()
  private insertSeq = 0

  add(t: Omit<VirtualTimer, 'seq'>): VirtualTimer {
    const timer: VirtualTimer = { ...t, seq: ++this.insertSeq }
    this.timers.set(timer.id, timer)
    return timer
  }

  clear(id: string): void {
    this.timers.delete(id)
  }

  has(id: string): boolean {
    return this.timers.has(id)
  }

  get size(): number {
    return this.timers.size
  }

  /** The single most-imminent timer (earliest due, FIFO on tie), or undefined. */
  earliest(): VirtualTimer | undefined {
    let best: VirtualTimer | undefined
    for (const t of this.timers.values()) {
      if (
        !best ||
        t.due < best.due ||
        (t.due === best.due && t.seq < best.seq)
      ) {
        best = t
      }
    }
    return best
  }

  /** All timers currently due (<= now), in fire order. */
  dueNow(): VirtualTimer[] {
    const out: VirtualTimer[] = []
    for (const t of this.timers.values()) {
      if (t.due <= this.now) out.push(t)
    }
    out.sort((a, b) => a.due - b.due || a.seq - b.seq)
    return out
  }

  /** Advance virtual time to the next pending deadline. Returns false if none. */
  advanceToNext(): boolean {
    const next = this.earliest()
    if (!next) return false
    if (next.due > this.now) this.now = next.due
    return true
  }

  /**
   * Re-arm an interval after it fires: bump its deadline by the period.
   * (We keep intervals firing on the virtual clock; the driver caps iterations
   * via the global step budget so an unbounded interval can't hang.)
   */
  rearm(timer: VirtualTimer): void {
    if (timer.intervalMs == null) {
      this.timers.delete(timer.id)
      return
    }
    timer.due = this.now + timer.intervalMs
    timer.seq = ++this.insertSeq
  }
}
