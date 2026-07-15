/**
 * CodeMirror 6 theme matching KKCode design tokens.
 * Reads CSS custom properties so theme switching is automatic.
 */
import { EditorView } from '@codemirror/view'
import { Extension } from '@codemirror/state'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'

/** Read a CSS variable value from :root (for use in JS context) */
function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

/**
 * Build a CodeMirror 6 theme using our OKLCH design tokens.
 * Called once at init; theme switching is handled by CSS data-theme attribute
 * on <html>, and CM6 reads tokens via CSS variables.
 */
export function buildEditorTheme(): Extension {
  return EditorView.theme({
    '&': {
      backgroundColor: 'var(--editor-bg)',
      color: 'var(--ink)',
      height: '100%',
      fontSize: 'var(--font-size-mono)',
      fontFamily: 'var(--font-mono)',
      lineHeight: 'var(--line-height-mono)',
    },
    '.cm-scroller': {
      fontFamily: 'var(--font-mono)',
      lineHeight: 'var(--line-height-mono)',
    },
    '.cm-content': {
      padding: '0',
      caretColor: 'var(--cursor)',
    },
    '.cm-gutters': {
      backgroundColor: 'var(--editor-gutter-bg)',
      color: 'var(--gutter-text)',
      border: 'none',
      borderRight: '1px solid var(--border-weak)',
    },
    '.cm-gutter.cm-lineNumbers .cm-gutterElement': {
      padding: '0 8px 0 12px',
      minWidth: '3.5ch',
      textAlign: 'right',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'transparent',
      color: 'var(--gutter-text-active)',
    },
    '.cm-activeLine': {
      backgroundColor: 'var(--active-line)',
    },
    '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'var(--selection) !important',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeftColor: 'var(--cursor)',
      borderLeftWidth: '2px',
    },
    '.cm-matchingBracket, .cm-nonmatchingBracket': {
      backgroundColor: 'var(--matching-bracket)',
      outline: 'none',
    },
    '.cm-searchMatch': {
      backgroundColor: 'var(--search-match)',
      borderRadius: '2px',
    },
    '.cm-searchMatch.cm-searchMatch-selected': {
      backgroundColor: 'var(--search-match-current)',
    },
    // Search panel — top of editor, Zed/VSCode style.
    '.cm-panels': {
      backgroundColor: 'var(--surface)',
      color: 'var(--ink)',
      borderBottom: '1px solid var(--border)',
    },
    '.cm-panels.cm-panels-top': {
      padding: 'var(--space-3) var(--space-4)',
    },
    '.cm-search': {
      display: 'flex',
      alignItems: 'center',
      gap: 'var(--space-2)',
      flexWrap: 'wrap',
    },
    '.cm-search input': {
      backgroundColor: 'var(--bg)',
      border: '1px solid var(--border)',
      borderRadius: 'var(--radius-sm)',
      padding: '3px 8px',
      color: 'var(--ink)',
      fontFamily: 'var(--font-mono)',
      fontSize: 'var(--font-size-sm)',
      minWidth: '160px',
    },
    '.cm-search input::placeholder': {
      color: 'var(--ink-faint)',
    },
    '.cm-search input:focus': {
      outline: 'none',
      borderColor: 'var(--accent)',
    },
    // All panel buttons: compact, square, subtle.
    '.cm-search button': {
      width: '24px',
      height: '24px',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 'var(--radius-sm)',
      color: 'var(--ink-faint)',
      fontSize: 'var(--font-size-sm)',
      fontFamily: 'var(--font-mono)',
      transition: 'background-color var(--duration-fast) var(--ease-out-quart), color var(--duration-fast) var(--ease-out-quart)',
    },
    '.cm-search button:hover:not(:disabled)': {
      backgroundColor: 'var(--surface-hover)',
      color: 'var(--ink)',
    },
    // Toggle buttons (case/regexp/word): active state via aria-pressed.
    // Per PRODUCT.md: accent as text color, not as decorative fill.
    '.cm-search button[aria-pressed="true"]': {
      backgroundColor: 'var(--accent-ghost)',
      color: 'var(--accent)',
    },
    '.cm-search button[aria-pressed="true"]:hover': {
      backgroundColor: 'var(--accent-ghost)',
      color: 'var(--accent-hover)',
    },
    // Match counter — right-aligned, faint.
    '.cm-search .cm-search-count': {
      color: 'var(--ink-faint)',
      fontSize: 'var(--font-size-xs)',
      fontFamily: 'var(--font-mono)',
      marginLeft: 'auto',
      padding: '0 var(--space-2)',
    },
    // Close button gets a slightly larger hit area feel via hover bg.
    '.cm-search button[name="close"]': {
      color: 'var(--ink-dim)',
    },
    '.cm-foldPlaceholder': {
      backgroundColor: 'var(--surface-2)',
      border: '1px solid var(--border)',
      borderRadius: 'var(--radius-sm)',
      color: 'var(--ink-dim)',
      fontSize: 'var(--font-size-xs)',
      padding: '0 4px',
    },
    '.cm-tooltip': {
      backgroundColor: 'var(--surface-2)',
      border: '1px solid var(--border-strong)',
      borderRadius: 'var(--radius-md)',
      boxShadow: 'var(--shadow-md)',
    },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
      backgroundColor: 'var(--accent-ghost)',
      color: 'var(--accent)',
    },
    '.cm-tooltipLint': {
      backgroundColor: 'var(--surface-2)',
      border: '1px solid var(--border-strong)',
    },
    '&.cm-editor.cm-focused': {
      outline: 'none',
    },
  })
}

/** Syntax highlight style using CSS variables (auto-themes) */
export function buildHighlightStyle(): Extension {
  const hs = HighlightStyle.define([
    { tag: [tags.keyword, tags.modifier, tags.self, tags.bool], color: 'var(--syn-kw)', fontStyle: 'italic' },
    { tag: [tags.string, tags.special(tags.string)], color: 'var(--syn-str)' },
    { tag: tags.comment, color: 'var(--syn-cmt)', fontStyle: 'italic' },
    { tag: [tags.number, tags.literal], color: 'var(--syn-num)' },
    { tag: tags.function(tags.variableName), color: 'var(--syn-fn)' },
    { tag: [tags.typeName, tags.namespace, tags.className], color: 'var(--syn-type)' },
    { tag: [tags.variableName, tags.propertyName], color: 'var(--syn-var)' },
    { tag: [tags.operator, tags.punctuation, tags.separator], color: 'var(--syn-punc)' },
    { tag: [tags.attributeName, tags.attributeValue], color: 'var(--syn-attr)' },
    { tag: tags.tagName, color: 'var(--syn-tag)' },
    { tag: tags.angleBracket, color: 'var(--syn-punc)' },
    { tag: tags.heading, color: 'var(--syn-kw)', fontWeight: 'bold' },
    { tag: [tags.link, tags.url], color: 'var(--syn-fn)', textDecoration: 'underline' },
    { tag: [tags.list, tags.quote], color: 'var(--syn-cmt)' },
    { tag: tags.meta, color: 'var(--syn-cmt)' },
  ])
  return syntaxHighlighting(hs)
}

/** Full editor theme bundle */
export function editorTheme(): Extension[] {
  return [buildEditorTheme(), buildHighlightStyle()]
}
