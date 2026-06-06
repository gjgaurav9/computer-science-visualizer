/**
 * Observability instrumentation (SPEC §4.6) — Agent A.
 *
 * Rewrites user source with acorn + magic-string so the running program emits
 * STACK_PUSH / STACK_POP at every function-body enter/exit and updates the
 * "current line" at every statement. This is for ANIMATION ONLY — it must never
 * change semantics (QuickJS owns those).
 *
 * We inject calls to hidden host functions that user code cannot plausibly
 * collide with:
 *   __rl_push(id, name, line)  — function entered
 *   __rl_pop(id)               — function exited (returns the wrapped value)
 *   __rl_line(line)            — a statement is about to run on this line
 *
 * Strategy for guaranteed pop-on-exit without a finally-per-function (which
 * would change `return`/`throw` line semantics subtly and bloat output): we
 * wrap each function body in a `try { ... } finally { __rl_pop(id) }`. The push
 * happens as the first statement. Returns/throws still propagate through the
 * finally, so the pop always fires — matching real stack-unwinding.
 */

import { parse } from 'acorn'
import MagicString from 'magic-string'
import type { Node } from 'acorn'

export interface InstrumentResult {
  code: string
  /** Map from synthetic frame id → friendly function name, for labels. */
  names: Map<string, string>
}

export class InstrumentError extends Error {
  line?: number
  constructor(message: string, line?: number) {
    super(message)
    this.name = 'InstrumentError'
    this.line = line
  }
}

// Minimal shapes for the acorn nodes we touch (acorn types are loose).
interface Pos {
  start: number
  end: number
  loc?: { start: { line: number }; end: { line: number } }
}
type AnyNode = Node & Pos & Record<string, unknown>

const FN_TYPES = new Set([
  'FunctionDeclaration',
  'FunctionExpression',
  'ArrowFunctionExpression',
])

function lineOf(node: AnyNode): number {
  return node.loc?.start.line ?? 1
}

function fnName(node: AnyNode, parent: AnyNode | null): string {
  const id = node.id as AnyNode | undefined
  if (id && typeof id.name === 'string') return id.name
  // var/const f = function/() => ...
  if (parent && parent.type === 'VariableDeclarator') {
    const vid = parent.id as AnyNode | undefined
    if (vid && typeof vid.name === 'string') return vid.name
  }
  // obj method: prop: function / { method() {} }
  if (parent && parent.type === 'Property') {
    const key = parent.key as AnyNode | undefined
    if (key && typeof key.name === 'string') return key.name
  }
  if (parent && parent.type === 'MethodDefinition') {
    const key = parent.key as AnyNode | undefined
    if (key && typeof key.name === 'string') return key.name
  }
  if (node.type === 'ArrowFunctionExpression') return '(arrow)'
  return '(anonymous)'
}

/**
 * Statement types whose START we annotate with __rl_line(n). We only annotate
 * statements that live directly in a block/program body so we never split an
 * expression. Declarations like function decls are skipped (they hoist).
 */
const TRACKED_STATEMENTS = new Set([
  'ExpressionStatement',
  'VariableDeclaration',
  'ReturnStatement',
  'IfStatement',
  'ForStatement',
  'ForInStatement',
  'ForOfStatement',
  'WhileStatement',
  'DoWhileStatement',
  'SwitchStatement',
  'ThrowStatement',
  'TryStatement',
  'BreakStatement',
  'ContinueStatement',
])

/**
 * Instrument user source. Throws InstrumentError on parse failure (the driver
 * turns that into a friendly RUNTIME_ERROR).
 */
export function instrument(source: string): InstrumentResult {
  let ast: AnyNode
  try {
    ast = parse(source, {
      ecmaVersion: 2023,
      sourceType: 'script',
      locations: true,
      allowAwaitOutsideFunction: false,
    }) as unknown as AnyNode
  } catch (e) {
    const err = e as { message?: string; loc?: { line?: number } }
    throw new InstrumentError(err.message ?? 'Syntax error', err.loc?.line)
  }

  const s = new MagicString(source)
  const names = new Map<string, string>()
  let fnCounter = 0

  // Walk the tree, tracking parent for naming.
  const visit = (node: AnyNode, parent: AnyNode | null) => {
    if (!node || typeof node.type !== 'string') return

    if (FN_TYPES.has(node.type)) {
      instrumentFunction(node, parent)
    }

    // Annotate statement starts that sit in a block/program/switch-case body.
    if (
      parent &&
      (parent.type === 'BlockStatement' ||
        parent.type === 'Program' ||
        parent.type === 'SwitchCase') &&
      TRACKED_STATEMENTS.has(node.type)
    ) {
      s.appendLeft(node.start, `__rl_line(${lineOf(node)});`)
    }

    // Recurse over child nodes.
    for (const key of Object.keys(node)) {
      if (key === 'type' || key === 'start' || key === 'end' || key === 'loc')
        continue
      const child = node[key]
      if (Array.isArray(child)) {
        for (const c of child) {
          if (c && typeof (c as AnyNode).type === 'string')
            visit(c as AnyNode, node)
        }
      } else if (child && typeof (child as AnyNode).type === 'string') {
        visit(child as AnyNode, node)
      }
    }
  }

  const instrumentFunction = (node: AnyNode, parent: AnyNode | null) => {
    const id = `fn${++fnCounter}`
    const name = fnName(node, parent)
    const line = lineOf(node)
    names.set(id, name)

    const body = node.body as AnyNode
    const isExpressionArrow =
      node.type === 'ArrowFunctionExpression' && body.type !== 'BlockStatement'

    if (isExpressionArrow) {
      // `(a) => expr`  →  `(a) => { __rl_push(...); try { return (expr) } finally { __rl_pop(...) } }`
      const exprStart = body.start
      const exprEnd = body.end
      s.appendLeft(
        exprStart,
        `{__rl_push(${JSON.stringify(id)},${JSON.stringify(name)},${line});try{return (`,
      )
      s.appendRight(exprEnd, `)}finally{__rl_pop(${JSON.stringify(id)});}}`)
    } else {
      // Block body: inject after the opening brace and wrap in try/finally.
      // body.start points at '{'. Insert right after it.
      const open = body.start + 1
      s.appendLeft(
        open,
        `__rl_push(${JSON.stringify(id)},${JSON.stringify(name)},${line});try{`,
      )
      // body.end points at '}'. Insert the finally just before it.
      const close = body.end - 1
      s.appendRight(close, `}finally{__rl_pop(${JSON.stringify(id)});}`)
    }
  }

  visit(ast, null)

  return { code: s.toString(), names }
}
