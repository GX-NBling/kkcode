<script setup lang="ts">
/**
 * EditorView — the CodeMirror 6 host component.
 *
 * Owns the single shared EditorView instance. On mount it:
 *  1. Creates an EditorView with an empty initial state.
 *  2. Registers it with the tabs store via setView() (which also catches up
 *     if a tab was opened before this component mounted).
 *  3. Wires the shared editorCallbacks registry to tabs store methods
 *     (onDirty/onCursor/onScroll) so any tab's state gets tracked correctly.
 *
 * Tab switching is handled by the tabs store (activateTab swaps view state).
 */
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { editorCallbacks } from '@/services/editorSetup'
import { useTabsStore } from '@/stores/tabs'

const tabs = useTabsStore()

const host = ref<HTMLElement | null>(null)
let view: EditorView | null = null

// Scroll tracking: CM6's ViewUpdate does not fire on pure scroll, so we listen
// to the scrollDOM directly. Throttled via rAF to avoid flooding the store.
let scrollRaf = 0
function onScroll() {
  if (!view || scrollRaf) return
  scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0
    if (!view) return
    const id = tabs.activeId
    if (id) editorCallbacks.onScroll(id, view.scrollDOM.scrollTop)
  })
}

onMounted(() => {
  if (!host.value) return

  // Wire callbacks before registering the view, so the first activation is
  // already tracked.
  editorCallbacks.onDirty = (tabId: string) => tabs.markDirty(tabId)
  editorCallbacks.onCursor = (tabId: string, line: number, col: number) =>
    tabs.updateCursor(tabId, line, col)
  editorCallbacks.onScroll = (tabId: string, scrollTop: number) =>
    tabs.updateScroll(tabId, scrollTop)

  view = new EditorView({
    state: EditorState.create({ doc: '', extensions: [] }),
    parent: host.value,
  })

  // Attach scroll listener (passive — we never preventDefault here)
  view.scrollDOM.addEventListener('scroll', onScroll, { passive: true })

  tabs.setView(view)
})

onBeforeUnmount(() => {
  if (view) {
    view.scrollDOM.removeEventListener('scroll', onScroll)
    if (scrollRaf) cancelAnimationFrame(scrollRaf)
    view.destroy()
    view = null
  }
})
</script>

<template>
  <div class="editor-host" ref="host" />
</template>

<style scoped>
.editor-host {
  flex: 1;
  min-height: 0;
  position: relative;
  background: var(--editor-bg);
  overflow: hidden;
}

/* CodeMirror fills its container */
.editor-host :deep(.cm-editor) {
  height: 100%;
}

.editor-host :deep(.cm-scroller) {
  overflow: auto;
}

/* Fold gutter marker */
.editor-host :deep(.cm-fold-marker) {
  display: inline-block;
  width: 14px;
  text-align: center;
  color: var(--ink-faint);
  cursor: pointer;
  font-size: 10px;
  transition: color var(--duration-fast) var(--ease-out-quart);
}

.editor-host :deep(.cm-fold-marker:hover) {
  color: var(--ink);
}

/* Fold gutter */
.editor-host :deep(.cm-gutter.cm-foldgutter) {
  width: 14px;
  padding: 0 2px;
}

/* Line numbers gutter min width to avoid jitter */
.editor-host :deep(.cm-gutter.cm-lineNumbers) {
  min-width: 3.5ch;
}

/* Tooltip (autocomplete) refinements */
.editor-host :deep(.cm-tooltip.cm-tooltip-autocomplete) {
  border-radius: var(--radius-md);
  overflow: hidden;
}

.editor-host :deep(.cm-tooltip-autocomplete > ul) {
  font-family: var(--font-mono);
  font-size: var(--font-size-mono);
}

.editor-host :deep(.cm-tooltip-autocomplete > ul > li) {
  padding: var(--space-1) var(--space-3);
}

/* Hide the editor host's own focus outline (CM handles its own) */
.editor-host:focus {
  outline: none;
}
</style>
