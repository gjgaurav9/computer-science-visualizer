/**
 * CodeMirror 6 wrapper for RunLoop (SPEC.md §7).
 *
 * Responsibilities:
 *  - JavaScript syntax highlighting (`@codemirror/lang-javascript`).
 *  - Controlled `value`/`onChange` (external value changes are reconciled
 *    without clobbering the cursor when the text already matches).
 *  - `readOnly` flag (driven during a run) via a reconfigurable Compartment.
 *  - `highlightLine` — a 1-based source line to highlight, implemented with a
 *    StateField + StateEffect carrying a line Decoration (the canonical CM6
 *    pattern; verified against @codemirror/{view,state} 6.x types in
 *    node_modules, not training data).
 *
 * Styling matches the app's shadcn/Tailwind look (incl. dark mode) via an
 * EditorView.theme using the CSS custom properties exposed in index.css.
 */

import { useEffect, useRef } from 'react'
import { EditorView, basicSetup } from 'codemirror'
import { keymap, lineNumbers } from '@codemirror/view'
import { EditorState, StateEffect, StateField, Compartment, type Extension } from '@codemirror/state'
import { Decoration, type DecorationSet } from '@codemirror/view'
import { indentWithTab } from '@codemirror/commands'
import { javascript } from '@codemirror/lang-javascript'

// ── current-line highlight: StateEffect carries the 1-based line (or null) ──

const setHighlightLine = StateEffect.define<number | null>()

const lineHighlightDeco = Decoration.line({ class: 'cm-runloop-active-line' })

const highlightField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none
  },
  update(deco, tr) {
    // Keep decorations in sync with edits, then apply any explicit set.
    deco = deco.map(tr.changes)
    for (const e of tr.effects) {
      if (e.is(setHighlightLine)) {
        const ln = e.value
        if (ln == null || ln < 1 || ln > tr.state.doc.lines) {
          deco = Decoration.none
        } else {
          const line = tr.state.doc.line(ln)
          deco = Decoration.set([lineHighlightDeco.range(line.from)])
        }
      }
    }
    return deco
  },
  provide: (f) => EditorView.decorations.from(f),
})

// shadcn/Tailwind-native theme. Colors come from index.css custom props so the
// editor tracks light/dark automatically.
const runloopTheme = EditorView.theme({
  '&': {
    backgroundColor: 'transparent',
    color: 'var(--foreground)',
    fontSize: '0.8125rem',
    height: '100%',
  },
  '.cm-scroller': {
    fontFamily:
      "var(--font-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)",
    lineHeight: '1.5',
  },
  '.cm-content': { padding: '0.5rem 0' },
  '&.cm-focused': { outline: 'none' },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    color: 'color-mix(in oklch, var(--muted-foreground), transparent 35%)',
    border: 'none',
  },
  '.cm-activeLineGutter': { backgroundColor: 'transparent' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 0.5rem 0 0.75rem' },
  '.cm-cursor': { borderLeftColor: 'var(--foreground)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': {
    backgroundColor: 'color-mix(in oklch, var(--primary), transparent 80%)',
  },
  '.cm-runloop-active-line': {
    backgroundColor: 'color-mix(in oklch, var(--chart-1, #facc15), transparent 60%)',
    boxShadow: 'inset 2px 0 0 0 var(--chart-2, #eab308)',
  },
})

export interface CodeEditorProps {
  value: string
  onChange?: (value: string) => void
  /** Read-only while a run is in progress. */
  readOnly?: boolean
  /** 1-based source line to highlight (the current execution line). */
  highlightLine?: number | null
  className?: string
  'aria-label'?: string
}

export function CodeEditor({
  value,
  onChange,
  readOnly = false,
  highlightLine = null,
  className,
  'aria-label': ariaLabel = 'Code editor',
}: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  const readOnlyCompartment = useRef(new Compartment())

  // Mount once.
  useEffect(() => {
    if (!hostRef.current) return

    const updateListener = EditorView.updateListener.of((u) => {
      if (u.docChanged) {
        onChangeRef.current?.(u.state.doc.toString())
      }
    })

    const extensions: Extension[] = [
      basicSetup,
      lineNumbers(),
      javascript(),
      keymap.of([indentWithTab]),
      highlightField,
      runloopTheme,
      EditorView.contentAttributes.of({ 'aria-label': ariaLabel }),
      readOnlyCompartment.current.of([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
      updateListener,
    ]

    const view = new EditorView({
      state: EditorState.create({ doc: value, extensions }),
      parent: hostRef.current,
    })
    viewRef.current = view

    // Apply initial highlight (if any) after the doc exists.
    view.dispatch({ effects: setHighlightLine.of(highlightLine) })

    return () => {
      view.destroy()
      viewRef.current = null
    }
    // Mount-only: subsequent prop changes are handled by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Reconcile external value changes (controlled component).
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const current = view.state.doc.toString()
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      })
    }
  }, [value])

  // Toggle read-only by reconfiguring the compartment.
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({
      effects: readOnlyCompartment.current.reconfigure([
        EditorState.readOnly.of(readOnly),
        EditorView.editable.of(!readOnly),
      ]),
    })
  }, [readOnly])

  // Drive the current-line highlight.
  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    view.dispatch({ effects: setHighlightLine.of(highlightLine ?? null) })
  }, [highlightLine])

  return (
    <div
      ref={hostRef}
      className={className}
      data-slot="code-editor"
      data-readonly={readOnly || undefined}
    />
  )
}

export default CodeEditor
