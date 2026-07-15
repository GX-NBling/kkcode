/**
 * Tabs store — the heart of the editor.
 *
 * Manages open file tabs and their CodeMirror 6 EditorState objects.
 * EditorState is stored in a non-reactive Map (Vue reactivity doesn't apply to CM6).
 * The EditorView is created once by the component and shared across tabs.
 *
 * Key invariants:
 * - states.get(id) always holds the latest EditorState for that tab
 * - When switching tabs, the component calls activateTab which swaps view state
 * - dirty is set true on any doc change, cleared on save
 * - hasExternalChange is set when StatFile detects a different modTime
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { EditorState, Text } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { api } from '@/services/api'
import { createState, reconfigure } from '@/services/editorSetup'
import { langNameFromPath } from '@/services/language'
import { basename } from '@/utils/path'
import { useSettingsStore } from '@/stores/settings'
import { useToastStore } from '@/stores/toast'
import type { Tab } from '@/types'

// Non-reactive storage — Vue must not track CM6 objects
const editorStates = new Map<string, EditorState>()
const savedDocs = new Map<string, Text>()
let sharedView: EditorView | null = null
let pollTimer: ReturnType<typeof setInterval> | null = null
let tabCounter = 0

// Recently closed tab paths (for "reopen closed" feature). Max 20.
const closedPaths: string[] = []
const closedPathsMax = 20

// ===== Session persistence =====
// We persist only the list of open file paths + active path. Document content
// is NOT persisted — it's re-read from disk on restore. Dirty (unsaved) tabs
// are restored as non-dirty (last-saved content). This matches VSCode's
// behavior for files that aren't in a git working tree.
const SESSION_KEY = 'kkcode:session'

interface PersistedSession {
  openPaths: string[]
  activePath: string | null
}

function loadSession(): PersistedSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PersistedSession
    if (!Array.isArray(parsed.openPaths)) return null
    return parsed
  } catch {
    return null
  }
}

function persistSession(openPaths: string[], activePath: string | null) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ openPaths, activePath }))
  } catch { /* ignore quota / private mode */ }
}

function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY)
  } catch { /* ignore */ }
}

export const useTabsStore = defineStore('tabs', () => {
  const tabs = ref<Tab[]>([])
  const activeId = ref<string | null>(null)
  const loading = ref(false)
  const hasReopenable = ref(false)

  const activeTab = computed(() => tabs.value.find(t => t.id === activeId.value) || null)
  const hasUnsavedChanges = computed(() => tabs.value.some(t => t.dirty))

  /** Write current open-tab paths + active path to localStorage. */
  function syncSession() {
    const openPaths = tabs.value.map(t => t.path)
    const activePath = activeTab.value?.path || null
    persistSession(openPaths, activePath)
  }

  /**
   * Restore the last session: reopen all persisted file paths, activate the
   * last active tab. Called once from App.vue onMounted, after the workspace
   * root has been restored. Files that no longer exist are silently skipped.
   */
  async function restoreSession(): Promise<void> {
    const session = loadSession()
    if (!session || session.openPaths.length === 0) return
    for (const p of session.openPaths) {
      try {
        await openFile(p)
      } catch {
        // File may have been deleted/moved since last session; skip silently.
      }
    }
    if (session.activePath) {
      const tab = tabs.value.find(t => t.path === session.activePath)
      if (tab) activateTab(tab.id)
    }
  }

  /** Set the shared EditorView (called once by EditorView component) */
  function setView(view: EditorView) {
    sharedView = view
    // Catch-up: if a tab was opened before the view existed, swap its state in.
    if (activeId.value && editorStates.has(activeId.value)) {
      view.setState(editorStates.get(activeId.value)!)
      view.focus()
    }
  }

  /** Store the current view state back to the map (before switching or saving) */
  function syncCurrentState() {
    if (!sharedView || !activeId.value) return
    editorStates.set(activeId.value, sharedView.state)
  }

  /** Open a file: read from disk, create EditorState, add tab */
  async function openFile(path: string): Promise<void> {
    // Already open? Just activate
    const existing = tabs.value.find(t => t.path === path)
    if (existing) {
      activateTab(existing.id)
      return
    }

    loading.value = true
    try {
      const content = await api.readFile(path)
      // Gentle heads-up for large files: CM6 holds the full doc in memory.
      // Backend caps at 50MB; for 10–50MB we warn but still open.
      if (content.Size > 10 * 1024 * 1024) {
        const mb = (content.Size / (1024 * 1024)).toFixed(1)
        useToastStore().warning(`大文件 ${mb}MB，编辑可能卡顿`)
      }
      const settings = useSettingsStore()
      const id = `tab-${++tabCounter}`

      const tab: Tab = {
        id,
        path: content.Path,
        name: basename(content.Path),
        dirty: false,
        lineEnd: content.LineEnd as '\n' | '\r\n',
        noTrailing: !content.Content.endsWith('\n') && content.Content.length > 0,
        modTime: content.ModTime,
        readOnly: content.ReadOnly,
        scrollTop: 0,
        cursorPos: { line: 1, col: 1 },
        hasExternalChange: false,
      }

      // Strip trailing newline from content for CM6 (we track it separately for save)
      let docContent = content.Content
      if (docContent.endsWith('\n')) {
        docContent = docContent.slice(0, -1)
      } else if (docContent.endsWith('\r\n')) {
        docContent = docContent.slice(0, -2)
      }

      // Create EditorState — dirty/cursor/scroll callbacks are wired globally
      // via the shared editorCallbacks registry (set by EditorView component).
      const state = createState(id, content.Path, docContent, settings.settings)
      editorStates.set(id, state)
      savedDocs.set(id, state.doc)

      tabs.value.push(tab)
      activateTab(id)
      syncSession()
    } finally {
      loading.value = false
    }
  }

  /** Activate a tab: save current state, swap view to new state */
  function activateTab(id: string) {
    if (activeId.value === id) return
    syncCurrentState()
    activeId.value = id
    syncSession()

    if (sharedView && editorStates.has(id)) {
      const state = editorStates.get(id)!
      sharedView.setState(state)
      // Apply current settings to this tab (catches up if settings changed
      // while the tab was inactive — states are immutable, so we reconfigure
      // the view and save the updated state back).
      const tab = tabs.value.find(t => t.id === id)
      const settings = useSettingsStore()
      if (tab) {
        reconfigure(sharedView, settings.settings, tab.path)
        editorStates.set(id, sharedView.state)
      }
      // Restore scroll position
      if (tab && tab.scrollTop > 0) {
        requestAnimationFrame(() => {
          sharedView?.scrollDOM.scrollTo(0, tab.scrollTop)
        })
      }
      sharedView.focus()
    }
  }

  /** Mark a tab dirty (called on doc change) */
  function markDirty(id: string) {
    const tab = tabs.value.find(t => t.id === id)
    if (tab && !tab.dirty) {
      tab.dirty = true
    }
    // Sync state to map
    if (sharedView && id === activeId.value) {
      editorStates.set(id, sharedView.state)
    }
  }

  /** Save a tab to disk */
  async function saveTab(id: string): Promise<void> {
    const tab = tabs.value.find(t => t.id === id)
    if (!tab || !tab.dirty) return

    // Sync current state if this is the active tab
    if (id === activeId.value && sharedView) {
      editorStates.set(id, sharedView.state)
    }

    const state = editorStates.get(id)
    if (!state) return

    const content = state.doc.toString()

    await api.writeFile({
      Path: tab.path,
      Content: content,
      LineEnd: tab.lineEnd,
      NoTrailing: tab.noTrailing,
    })

    // Update saved doc and clear dirty
    savedDocs.set(id, state.doc)
    tab.dirty = false
    tab.hasExternalChange = false

    // Refresh modTime
    try {
      const meta = await api.statFile(tab.path)
      tab.modTime = meta.ModTime
    } catch { /* ignore */ }
  }

  /** Close a tab. Returns true if closed, false if cancelled. */
  async function closeTab(id: string): Promise<boolean> {
    const tab = tabs.value.find(t => t.id === id)
    if (!tab) return true

    if (tab.dirty) {
      const confirmed = window.confirm(`"${tab.name}" 有未保存的修改，确认关闭？`)
      if (!confirmed) return false
    }

    // Sync state if active
    if (id === activeId.value) syncCurrentState()

    // Track for "reopen closed"
    closedPaths.push(tab.path)
    if (closedPaths.length > closedPathsMax) closedPaths.shift()
    hasReopenable.value = true

    // Clean up
    editorStates.delete(id)
    savedDocs.delete(id)
    const idx = tabs.value.findIndex(t => t.id === id)
    tabs.value.splice(idx, 1)

    // Activate neighbor
    if (activeId.value === id) {
      const next = tabs.value[idx] || tabs.value[idx - 1] || null
      if (next) {
        activateTab(next.id)
      } else {
        activeId.value = null
        if (sharedView) {
          sharedView.setState(EditorState.create({ doc: '' }))
        }
      }
    }

    syncSession()
    return true
  }

  /** Close all tabs except the specified one */
  async function closeOthers(keepId: string): Promise<void> {
    const toClose = tabs.value.filter(t => t.id !== keepId).map(t => t.id)
    for (const id of toClose) {
      await closeTab(id)
    }
  }

  /** Close all tabs to the right of the specified one */
  async function closeToRight(id: string): Promise<void> {
    const idx = tabs.value.findIndex(t => t.id === id)
    if (idx < 0) return
    const toClose = tabs.value.slice(idx + 1).map(t => t.id)
    for (const cid of toClose) {
      await closeTab(cid)
    }
  }

  /** Reopen the most recently closed tab */
  async function reopenClosed(): Promise<void> {
    const path = closedPaths.pop()
    hasReopenable.value = closedPaths.length > 0
    if (path) await openFile(path)
  }

  /** Save all dirty tabs */
  async function saveAll(): Promise<void> {
    for (const tab of tabs.value) {
      if (tab.dirty) await saveTab(tab.id)
    }
  }

  /** Reload file from disk (discard local changes) */
  async function reloadTab(id: string): Promise<void> {
    const tab = tabs.value.find(t => t.id === id)
    if (!tab) return

    const content = await api.readFile(tab.path)
    let docContent = content.Content
    if (docContent.endsWith('\n')) docContent = docContent.slice(0, -1)
    else if (docContent.endsWith('\r\n')) docContent = docContent.slice(0, -2)

    const settings = useSettingsStore()
    const newState = createState(id, tab.path, docContent, settings.settings)

    editorStates.set(id, newState)
    savedDocs.set(id, newState.doc)
    tab.dirty = false
    tab.modTime = content.ModTime
    tab.hasExternalChange = false
    tab.lineEnd = content.LineEnd as '\n' | '\r\n'
    tab.noTrailing = !content.Content.endsWith('\n') && content.Content.length > 0

    if (id === activeId.value && sharedView) {
      sharedView.setState(newState)
      sharedView.focus()
    }
  }

  /** Update cursor position (called by editor component) */
  function updateCursor(id: string, line: number, col: number) {
    const tab = tabs.value.find(t => t.id === id)
    if (tab) {
      tab.cursorPos = { line, col }
    }
  }

  /**
   * Jump to a line:col in the active tab. Used by workspace search results
   * and "go to line" (Ctrl+G). Clamps line/col to document bounds.
   */
  function jumpToPosition(line: number, col: number) {
    if (!sharedView) return
    const doc = sharedView.state.doc
    const ln = Math.max(1, Math.min(line, doc.lines))
    const lineObj = doc.line(ln)
    const c = Math.max(1, Math.min(col, lineObj.length + 1))
    const pos = lineObj.from + (c - 1)
    sharedView.dispatch({
      selection: { anchor: pos, head: pos },
      scrollIntoView: true,
    })
    sharedView.focus()
    // Track cursor
    const id = activeId.value
    if (id) updateCursor(id, ln, c)
  }

  /**
   * Sync open tabs after a file rename. Updates tab paths (and names) for
   * tabs whose path matches oldPath or lives inside it (directory rename).
   * EditorState is rebuilt for the new path so language detection updates.
   */
  function notifyFileRenamed(oldPath: string, newPath: string) {
    const sep = oldPath.includes('\\') ? '\\' : '/'
    for (const tab of tabs.value) {
      let newTabPath: string | null = null
      if (tab.path === oldPath) {
        newTabPath = newPath
      } else if (tab.path.startsWith(oldPath + sep)) {
        newTabPath = newPath + tab.path.slice(oldPath.length)
      }
      if (newTabPath) {
        const oldId = tab.id
        const state = editorStates.get(oldId)
        tab.path = newTabPath
        tab.name = basename(newTabPath)
        if (state) {
          // Rebuild state with new path (so language extension updates)
          const settings = useSettingsStore()
          const newState = createState(oldId, newTabPath, state.doc.toString(), settings.settings)
          editorStates.set(oldId, newState)
          if (activeId.value === oldId && sharedView) {
            sharedView.setState(newState)
          }
        }
      }
    }
  }

  /**
   * Sync open tabs after a file/directory delete. Force-closes any tabs
   * whose path matches or lives inside the deleted path. Dirty tabs are
   * closed without prompting (the file is gone regardless).
   */
  function notifyFileDeleted(path: string) {
    const sep = path.includes('\\') ? '\\' : '/'
    const toClose = tabs.value.filter(t =>
      t.path === path || t.path.startsWith(path + sep)
    ).map(t => t.id)
    for (const id of toClose) {
      // Bypass closeTab's dirty confirmation — file is already gone
      editorStates.delete(id)
      savedDocs.delete(id)
      const idx = tabs.value.findIndex(t => t.id === id)
      if (idx >= 0) tabs.value.splice(idx, 1)
      if (activeId.value === id) {
        const next = tabs.value[idx] || tabs.value[idx - 1] || null
        if (next) {
          activateTab(next.id)
        } else {
          activeId.value = null
          if (sharedView) sharedView.setState(EditorState.create({ doc: '' }))
        }
      }
    }
    syncSession()
  }

  /** Update scroll position (called on scroll) */
  function updateScroll(id: string, scrollTop: number) {
    const tab = tabs.value.find(t => t.id === id)
    if (tab) {
      tab.scrollTop = scrollTop
    }
  }

  /** Check active tab for external modifications */
  async function checkExternalMods(): Promise<void> {
    if (!activeId.value) return
    const tab = tabs.value.find(t => t.id === activeId.value)
    if (!tab || tab.dirty) return // Don't check if user has unsaved edits

    try {
      const meta = await api.statFile(tab.path)
      if (meta.Exists && meta.ModTime !== tab.modTime) {
        tab.hasExternalChange = true
      }
    } catch { /* ignore */ }
  }

  /** Start polling for external file changes */
  function startPolling() {
    if (pollTimer) return
    pollTimer = setInterval(checkExternalMods, 3000)
  }

  /** Stop polling */
  function stopPolling() {
    if (pollTimer) {
      clearInterval(pollTimer)
      pollTimer = null
    }
  }

  /** Reconfigure editor when settings change */
  function applySettings() {
    if (!sharedView || !activeId.value) return
    const tab = tabs.value.find(t => t.id === activeId.value)
    if (!tab) return
    const settings = useSettingsStore()
    reconfigure(sharedView, settings.settings, tab.path)
    // Re-save state
    editorStates.set(activeId.value, sharedView.state)
  }

  /** Get language name for active tab */
  const activeLangName = computed(() => {
    if (!activeTab.value) return ''
    return langNameFromPath(activeTab.value.path)
  })

  return {
    tabs,
    activeId,
    activeTab,
    activeLangName,
    hasUnsavedChanges,
    hasReopenable,
    loading,
    setView,
    openFile,
    activateTab,
    markDirty,
    saveTab,
    closeTab,
    closeOthers,
    closeToRight,
    reopenClosed,
    saveAll,
    reloadTab,
    restoreSession,
    updateCursor,
    jumpToPosition,
    notifyFileRenamed,
    notifyFileDeleted,
    updateScroll,
    checkExternalMods,
    startPolling,
    stopPolling,
    applySettings,
  }
})
