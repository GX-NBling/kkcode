/**
 * Workspace store — manages the root directory.
 * File tree state is managed in the FileTree component (imperative tree ops).
 * Root path is persisted to localStorage so the last workspace reopens on launch.
 */
import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '@/services/api'

const STORAGE_KEY = 'kkcode:workspace'

interface PersistedWorkspace {
  root: string
  rootName: string
}

function loadPersisted(): PersistedWorkspace | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PersistedWorkspace
    if (!parsed.root) return null
    return parsed
  } catch {
    return null
  }
}

function persist(root: string, rootName: string) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ root, rootName }))
  } catch {
    // localStorage may be unavailable (private mode, quota); ignore.
  }
}

function clearPersisted() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch { /* ignore */ }
}

export const useWorkspaceStore = defineStore('workspace', () => {
  // Initialize from persisted state so the UI shows the last workspace immediately.
  const persisted = loadPersisted()
  const root = ref(persisted?.root || '')
  const rootName = ref(persisted?.rootName || '')

  async function openDirectory(): Promise<boolean> {
    const path = await api.openDirectoryDialog()
    if (!path) return false
    root.value = path
    rootName.value = path.split(/[\\/]/).pop() || path
    persist(root.value, rootName.value)
    // Sync to Go backend (file watcher, root-aware APIs)
    try {
      await api.setRoot(path)
    } catch { /* ignore — backend may not be ready in dev */ }
    return true
  }

  function setRoot(path: string, name?: string) {
    root.value = path
    rootName.value = name || path.split(/[\\/]/).pop() || path
    persist(root.value, rootName.value)
  }

  function clear() {
    root.value = ''
    rootName.value = ''
    clearPersisted()
  }

  return { root, rootName, openDirectory, setRoot, clear }
})
