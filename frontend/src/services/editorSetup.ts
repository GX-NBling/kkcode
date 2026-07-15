/**
 * CodeMirror 6 editor setup — extensions, compartments, and state factory.
 * Centralizes CM6 configuration so the store and component share one source of truth.
 */
import { Compartment, EditorState, Extension } from '@codemirror/state'
import { EditorView, keymap, drawSelection, highlightActiveLine, highlightActiveLineGutter, dropCursor, rectangularSelection, crosshairCursor, lineNumbers } from '@codemirror/view'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, indentOnInput, foldGutter, codeFolding, foldKeymap } from '@codemirror/language'
import { search, searchKeymap, highlightSelectionMatches } from '@codemirror/search'
import { autocompletion, completionKeymap, closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { editorTheme } from '@/services/cmTheme'
import { getLanguageExtension } from '@/services/language'
import type { Settings } from '@/types'

/** Compartments for runtime-reconfigurable settings */
export const compartments = {
  language: new Compartment(),
  theme: new Compartment(),
  tabSize: new Compartment(),
  lineWrapping: new Compartment(),
  lineNumbers: new Compartment(),
  activeLine: new Compartment(),
  bracketMatching: new Compartment(),
}

/** Callbacks invoked by editor update listener */
export interface EditorCallbacks {
  onDirty: (tabId: string) => void
  onCursor: (tabId: string, line: number, col: number) => void
  onScroll: (tabId: string, scrollTop: number) => void
}

/** Shared callback registry — set by the tabs store */
export const editorCallbacks: EditorCallbacks = {
  onDirty: () => {},
  onCursor: () => {},
  onScroll: () => {},
}

/** Build extensions for an editor state */
function buildExtensions(tabId: string, path: string, settings: Settings): Extension[] {
  const langExt = getLanguageExtension(path)

  return [
    history(),
    drawSelection(),
    dropCursor(),
    indentOnInput(),
    codeFolding(),
    rectangularSelection(),
    crosshairCursor(),
    highlightSelectionMatches(),
    autocompletion(),

    // In-file search & replace panel (Ctrl+F / Ctrl+H via searchKeymap).
    // Top panel — Zed/VSCode convention. Defaults: case-insensitive, literal,
    // no regex, no whole-word. User toggles in-panel.
    search({ top: true }),

    compartments.language.of(langExt ? [langExt] : []),
    compartments.theme.of(editorTheme()),
    compartments.tabSize.of(EditorState.tabSize.of(settings.tabSize)),
    compartments.lineWrapping.of(settings.wordWrap ? [EditorView.lineWrapping] : []),
    compartments.lineNumbers.of(settings.showLineNumbers ? [lineNumbers()] : []),
    compartments.activeLine.of(settings.highlightActiveLine ? [highlightActiveLine(), highlightActiveLineGutter()] : []),
    compartments.bracketMatching.of(settings.bracketPairColorization ? [bracketMatching()] : []),
    closeBrackets(),

    foldGutter({
      markerDOM: (open) => {
        const el = document.createElement('span')
        el.textContent = open ? '▾' : '▸'
        el.className = 'cm-fold-marker'
        return el
      },
    }),

    keymap.of([
      ...closeBracketsKeymap,
      ...defaultKeymap,
      ...searchKeymap,
      ...historyKeymap,
      ...foldKeymap,
      ...completionKeymap,
      indentWithTab,
    ]),

    // Single update listener for dirty + cursor tracking.
    // Scroll is tracked via a DOM scroll listener in the EditorView component
    // (ViewUpdate does not fire on pure scroll, and has no `scrollChanged`).
    EditorView.updateListener.of((vu) => {
      if (vu.docChanged) {
        editorCallbacks.onDirty(tabId)
      }
      if (vu.selectionSet || vu.docChanged) {
        const head = vu.state.selection.main.head
        const line = vu.state.doc.lineAt(head)
        editorCallbacks.onCursor(tabId, line.number, head - line.from + 1)
      }
    }),

    EditorView.contentAttributes.of({ 'spellcheck': 'false' }),
  ]
}

/** Create a new EditorState for a document */
export function createState(tabId: string, path: string, content: string, settings: Settings): EditorState {
  return EditorState.create({
    doc: content,
    extensions: buildExtensions(tabId, path, settings),
  })
}

/**
 * Reconfigure compartments when settings change.
 * Called on the active editor view when settings are updated.
 */
export function reconfigure(view: EditorView | null, settings: Settings, path: string) {
  if (!view) return
  const langExt = getLanguageExtension(path)
  const effects: any[] = [
    compartments.language.reconfigure(langExt ? [langExt] : []),
    compartments.theme.reconfigure(editorTheme()),
    compartments.tabSize.reconfigure(EditorState.tabSize.of(settings.tabSize)),
    compartments.lineWrapping.reconfigure(settings.wordWrap ? [EditorView.lineWrapping] : []),
    compartments.lineNumbers.reconfigure(settings.showLineNumbers ? [lineNumbers()] : []),
    compartments.activeLine.reconfigure(settings.highlightActiveLine ? [highlightActiveLine(), highlightActiveLineGutter()] : []),
    compartments.bracketMatching.reconfigure(settings.bracketPairColorization ? [bracketMatching()] : []),
  ]
  view.dispatch({ effects })
}
