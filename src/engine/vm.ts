/**
 * QuickJS VM wrapper (SPEC §4.1–4.2, §4.6, §9) — Agent A.
 *
 * Owns the real engine. Responsibilities:
 *  - Load a QuickJS WASM module (variant selectable; Node tests use RELEASE_SYNC
 *    via a fs-loaded wasmfile — see `loadModule`).
 *  - Bind host functions the user code calls (console, the instrumentation
 *    hooks __rl_push/__rl_pop/__rl_line, plus whatever the host installs).
 *  - Step microtasks ONE AT A TIME via runtime.executePendingJobs(1), emitting a
 *    MICROTASK_DEQUEUE per job and deriving MICROTASK_ENQUEUE from hasPendingJob
 *    deltas (QuickJS exposes no enqueue hook).
 *  - Safety: memory limit, max stack, interrupt handler with a step budget.
 *
 * Microtask semantics are 100% the engine's. nextTick (Node) is NOT a microtask
 * here — the host owns a separate nextTick queue and drains it itself; only true
 * Promise jobs live inside QuickJS.
 */

import {
  newQuickJSWASMModule,
  RELEASE_SYNC,
  type QuickJSContext,
  type QuickJSRuntime,
  type QuickJSWASMModule,
  type QuickJSHandle,
} from 'quickjs-emscripten'

/** Pluggable WASM variant loader so Phase 2 can wire the browser/worker path. */
export type ModuleLoader = () => Promise<QuickJSWASMModule>

let cachedSyncModule: QuickJSWASMModule | undefined

/** Default loader: RELEASE_SYNC, which loads its wasm via fs under Node. */
export const defaultModuleLoader: ModuleLoader = async () => {
  if (!cachedSyncModule) cachedSyncModule = await newQuickJSWASMModule(RELEASE_SYNC)
  return cachedSyncModule
}

export interface VMHooks {
  /** console.log/warn/error → CONSOLE event. */
  onConsole: (level: 'log' | 'warn' | 'error', args: string[]) => void
  /** instrumentation: function entered. */
  onPush: (id: string, name: string, line: number) => void
  /** instrumentation: function exited. */
  onPop: (id: string) => void
  /** instrumentation: statement on this line is about to run. */
  onLine: (line: number) => void
}

const MEMORY_LIMIT = 64 * 1024 * 1024 // 64MB (SPEC §9)
const MAX_STACK = 512 * 1024
const DEFAULT_INTERRUPT_BUDGET = 5_000_000 // interrupt-callback ticks per run
const DEFAULT_CPU_DEADLINE_MS = 2000 // wall-clock cap on synchronous CPU time

export class VM {
  private rt!: QuickJSRuntime
  ctx!: QuickJSContext
  private interruptCount = 0
  private interruptBudget = DEFAULT_INTERRUPT_BUDGET
  private cpuDeadlineMs = DEFAULT_CPU_DEADLINE_MS
  private deadline = Infinity
  /** Tracks the line the user program last reported via __rl_line. */
  currentLine = 1
  /** True once the interrupt budget is exhausted (infinite-loop guard). */
  interrupted = false

  private module: QuickJSWASMModule
  private constructor(module: QuickJSWASMModule) {
    this.module = module
  }

  static async create(
    hooks: VMHooks,
    loader: ModuleLoader = defaultModuleLoader,
  ): Promise<VM> {
    const module = await loader()
    const vm = new VM(module)
    vm.init(hooks)
    return vm
  }

  private init(hooks: VMHooks): void {
    this.rt = this.module.newRuntime()
    this.rt.setMemoryLimit(MEMORY_LIMIT)
    this.rt.setMaxStackSize(MAX_STACK)
    this.rt.setInterruptHandler(() => {
      // Sample the wall clock only every Nth tick (Date.now is comparatively
      // expensive); cap on either the opcode count or the CPU deadline.
      if (++this.interruptCount > this.interruptBudget) {
        this.interrupted = true
        return true
      }
      if ((this.interruptCount & 0x3fff) === 0 && Date.now() > this.deadline) {
        this.interrupted = true
        return true
      }
      return false
    })
    this.ctx = this.rt.newContext()
    this.deadline = Date.now() + this.cpuDeadlineMs
    this.bindCore(hooks)
  }

  private bindCore(hooks: VMHooks): void {
    const ctx = this.ctx

    // console.{log,warn,error}
    const consoleObj = ctx.newObject()
    for (const level of ['log', 'warn', 'error'] as const) {
      const fn = ctx.newFunction(level, (...args) => {
        hooks.onConsole(
          level,
          args.map((a) => this.stringify(a)),
        )
      })
      ctx.setProp(consoleObj, level, fn)
      fn.dispose()
    }
    ctx.setProp(ctx.global, 'console', consoleObj)
    consoleObj.dispose()

    // Instrumentation hooks (hidden host fns).
    const push = ctx.newFunction('__rl_push', (idH, nameH, lineH) => {
      hooks.onPush(ctx.getString(idH), ctx.getString(nameH), ctx.getNumber(lineH))
    })
    ctx.setProp(ctx.global, '__rl_push', push)
    push.dispose()

    const pop = ctx.newFunction('__rl_pop', (idH) => {
      hooks.onPop(ctx.getString(idH))
    })
    ctx.setProp(ctx.global, '__rl_pop', pop)
    pop.dispose()

    const lineFn = ctx.newFunction('__rl_line', (lineH) => {
      const line = ctx.getNumber(lineH)
      this.currentLine = line
      hooks.onLine(line)
    })
    ctx.setProp(ctx.global, '__rl_line', lineFn)
    lineFn.dispose()
  }

  /**
   * Install a raw host function at a global name or nested path
   * ('fs.readFile'). The implementation receives the raw arg handles (borrowed
   * — dup() any it wants to retain past the call) and may return a handle, a
   * native value (auto-converted), or nothing (→ undefined).
   *
   * Intermediate objects (e.g. `fs`, `process`) are created as needed.
   */
  defineRawFn(
    name: string,
    fn: (handles: QuickJSHandle[]) => QuickJSHandle | unknown,
  ): void {
    const ctx = this.ctx
    const parts = name.split('.')
    const leaf = parts.pop()!

    let parent = ctx.global
    let parentOwned = false
    const release = () => {
      if (parentOwned) parent.dispose()
    }
    for (const part of parts) {
      const next = ctx.getProp(parent, part)
      if (ctx.typeof(next) === 'undefined') {
        next.dispose()
        const obj = ctx.newObject()
        ctx.setProp(parent, part, obj)
        release()
        parent = obj
        parentOwned = true
      } else {
        release()
        parent = next
        parentOwned = true
      }
    }

    const hostFn = ctx.newFunction(leaf, (...handles) => {
      const result = fn(handles)
      if (result == null) return undefined
      // A QuickJSHandle is a Lifetime with an `alive` getter + dispose.
      if (typeof result === 'object' && 'dispose' in (result as object)) {
        return result as QuickJSHandle
      }
      return this.toHandle(result)
    })
    ctx.setProp(parent, leaf, hostFn)
    hostFn.dispose()
    release()
  }

  /** Format a raw handle the way console would (for labels / args). */
  format(handle: QuickJSHandle): string {
    return this.stringify(handle)
  }

  /** Read a number arg with a fallback (for delay args etc.). */
  asNumber(handle: QuickJSHandle | undefined, fallback = 0): number {
    if (!handle || this.ctx.typeof(handle) !== 'number') return fallback
    const n = this.ctx.getNumber(handle)
    return Number.isFinite(n) ? n : fallback
  }

  asString(handle: QuickJSHandle | undefined, fallback = ''): string {
    if (!handle || this.ctx.typeof(handle) !== 'string') return fallback
    return this.ctx.getString(handle)
  }

  isFunction(handle: QuickJSHandle | undefined): boolean {
    return !!handle && this.ctx.typeof(handle) === 'function'
  }

  /** Convert a native value into a fresh QuickJS handle (limited set). */
  toHandle(value: unknown): QuickJSHandle | undefined {
    const ctx = this.ctx
    if (value === undefined) return undefined
    if (value === null) return ctx.null
    if (typeof value === 'number') return ctx.newNumber(value)
    if (typeof value === 'string') return ctx.newString(value)
    if (typeof value === 'boolean') return value ? ctx.true : ctx.false
    return undefined
  }

  /** Evaluate the (already-instrumented) top-level program. */
  evalMain(code: string): { error?: string; errorLine?: number } {
    const result = this.ctx.evalCode(code, 'user.js')
    if (result.error) {
      const info = this.dumpError(result.error)
      result.error.dispose()
      return info
    }
    result.value.dispose()
    return {}
  }

  /**
   * Call a stored callback handle; report any thrown error. Optional native
   * args are converted to handles (used by fs.readFile's `(err, data)` cb).
   */
  callCallback(
    handle: QuickJSHandle,
    args: unknown[] = [],
  ): { error?: string; errorLine?: number } {
    // Only number/string become fresh handles we must dispose; null/bool/
    // undefined map to context constants which must NOT be disposed.
    const argHandles: QuickJSHandle[] = []
    const fresh: QuickJSHandle[] = []
    for (const a of args) {
      if (typeof a === 'number' || typeof a === 'string') {
        const h = this.toHandle(a)!
        argHandles.push(h)
        fresh.push(h)
      } else {
        argHandles.push(this.ctx.undefined)
      }
    }
    const result = this.ctx.callFunction(handle, this.ctx.undefined, ...argHandles)
    for (const h of fresh) h.dispose()
    if (result.error) {
      const info = this.dumpError(result.error)
      result.error.dispose()
      return info
    }
    result.value.dispose()
    return {}
  }

  hasPendingJob(): boolean {
    return this.rt.hasPendingJob()
  }

  /**
   * Run exactly ONE pending Promise job. Returns:
   *  - { ran: true } if a job executed
   *  - { ran: false } if there were none
   *  - { ran:false, error } if the job threw at the top level
   */
  stepMicrotask(): { ran: boolean; error?: string; errorLine?: number } {
    if (!this.rt.hasPendingJob()) return { ran: false }
    const res = this.rt.executePendingJobs(1)
    if (res.error) {
      const info = this.dumpError(res.error)
      res.error.dispose()
      return { ran: false, ...info }
    }
    const n = res.value
    res.dispose?.()
    return { ran: n > 0 }
  }

  private stringify(handle: QuickJSHandle): string {
    const v = this.dump(handle)
    return formatArg(v)
  }

  private dump(handle: QuickJSHandle): unknown {
    try {
      return this.ctx.dump(handle)
    } catch {
      return undefined
    }
  }

  private dumpError(handle: QuickJSHandle): {
    error: string
    errorLine?: number
  } {
    const ctx = this.ctx
    try {
      const nameH = ctx.getProp(handle, 'name')
      const msgH = ctx.getProp(handle, 'message')
      const name = ctx.typeof(nameH) === 'string' ? ctx.getString(nameH) : ''
      const msg = ctx.typeof(msgH) === 'string' ? ctx.getString(msgH) : ''
      nameH.dispose()
      msgH.dispose()
      const text = name && msg ? `${name}: ${msg}` : msg || name || String(ctx.dump(handle))
      return { error: text, errorLine: this.currentLine }
    } catch {
      return { error: 'Error', errorLine: this.currentLine }
    }
  }

  setInterruptBudget(n: number): void {
    this.interruptBudget = n
  }

  /** Arm the wall-clock CPU deadline (ms from now). */
  setCpuDeadline(ms: number): void {
    this.cpuDeadlineMs = ms
    this.deadline = Date.now() + ms
  }

  dispose(): void {
    try {
      this.ctx.dispose()
    } catch {
      /* already disposed */
    }
    try {
      this.rt.dispose()
    } catch {
      /* already disposed */
    }
  }
}

/** Render a dumped VM value the way console would (compact, deterministic). */
export function formatArg(v: unknown): string {
  if (typeof v === 'string') return v
  if (v === undefined) return 'undefined'
  if (v === null) return 'null'
  if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'bigint')
    return String(v)
  if (typeof v === 'function') return 'function'
  try {
    return JSON.stringify(v)
  } catch {
    return String(v)
  }
}
