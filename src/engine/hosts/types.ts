/**
 * HostScheduler contract (SPEC §4.4) — Agent A.
 *
 * The core (`runProgram`) builds an EngineCtx (VM + emitter + virtual clock +
 * the cross-host queues), installs the host's API surface into the VM, then
 * hands control to the host's `runLoop`. Microtask semantics come from the VM;
 * the host owns macrotask / phase scheduling and emits the teaching LOOP_TICK
 * captions.
 */

import type { QuickJSHandle } from 'quickjs-emscripten'
import type { Emitter } from '../emitter'
import type { VirtualClock } from '../clock'
import type { VM } from '../vm'

/** A queued macrotask (browser task queue / node timer or check callback). */
export interface QueuedTask {
  id: string
  label: string
  /** Retained callback handle (caller dup()'d it), if invoked directly. */
  cb?: QuickJSHandle
  /** Args to invoke the callback with (e.g. I/O cb gets [null, data]). */
  args?: unknown[]
  /** The WEBAPI entry this task originated from, if any. */
  fromWebApi?: string
  /** Alternative to cb: a bound runnable (used for timers that re-arm). */
  run?: () => void
}

/** A queued microtask-like item we track for the UI (queueMicrotask / nextTick). */
export interface QueuedMicro {
  id: string
  label: string
  cb: QuickJSHandle
}

export interface EngineCtx {
  vm: VM
  emitter: Emitter
  clock: VirtualClock
  /**
   * Global step budget guarding against runaway loops/floods (SPEC §9). Each
   * macrotask / microtask / nextTick callback decrements it; at zero the host
   * stops and emits a RUNTIME_ERROR.
   */
  budget: { remaining: number }
  /** Set when a top-level RUNTIME_ERROR was emitted and the run should stop. */
  aborted: boolean
}

export interface Host {
  readonly kind: 'browser' | 'node'
  /** Install this host's global APIs into the VM (setTimeout, etc.). */
  install(ctx: EngineCtx): void
  /** Drive the event loop to completion, emitting events as it goes. */
  runLoop(ctx: EngineCtx): void
}
