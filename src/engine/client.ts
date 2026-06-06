/**
 * Main-thread client helper (SPEC §8 item 7) — Agent A.
 *
 * A thin, typed wrapper around the engine Web Worker. Phase 2 (integration)
 * wires this into the Zustand store; it is intentionally framework-agnostic.
 *
 * Usage:
 *   const client = new EngineClient()
 *   client.onMessage((msg) => store.apply(msg))
 *   client.run({ type: 'run', code, host: 'browser', mode: 'auto', speed: 1 })
 */

import type { ControlMsg, WorkerMsg } from '@/contract/runtime-events'

export type WorkerMsgHandler = (msg: WorkerMsg) => void

/** Construct the engine worker. Kept here so the URL pattern lives in one place. */
export function createEngineWorker(): Worker {
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
}

export class EngineClient {
  private worker: Worker
  private handlers = new Set<WorkerMsgHandler>()

  constructor(worker: Worker = createEngineWorker()) {
    this.worker = worker
    this.worker.onmessage = (e: MessageEvent<WorkerMsg>) => {
      for (const h of this.handlers) h(e.data)
    }
  }

  onMessage(handler: WorkerMsgHandler): () => void {
    this.handlers.add(handler)
    return () => this.handlers.delete(handler)
  }

  send(msg: ControlMsg): void {
    this.worker.postMessage(msg)
  }

  // Convenience methods mirroring the control protocol.
  run(args: Omit<Extract<ControlMsg, { type: 'run' }>, 'type'>): void {
    this.send({ type: 'run', ...args })
  }
  step(): void {
    this.send({ type: 'step' })
  }
  pause(): void {
    this.send({ type: 'pause' })
  }
  resume(): void {
    this.send({ type: 'resume' })
  }
  reset(): void {
    this.send({ type: 'reset' })
  }
  simulateEvent(id: string): void {
    this.send({ type: 'simulate-event', id })
  }

  dispose(): void {
    this.handlers.clear()
    this.worker.terminate()
  }
}
