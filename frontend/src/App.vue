<script setup lang="ts">
import { ref, onMounted, onUnmounted, computed, watch, nextTick } from 'vue'
import { EventsOn, OnFileDrop, OnFileDropOff } from '../wailsjs/runtime/runtime'
import TitleBar from '@/components/TitleBar.vue'
import ActivityBar from '@/components/ActivityBar.vue'
import Sidebar from '@/components/Sidebar.vue'
import TabBar from '@/components/TabBar.vue'
import EditorView from '@/components/EditorView.vue'
import StatusBar from '@/components/StatusBar.vue'
import CommandPalette from '@/components/CommandPalette.vue'
import SettingsModal from '@/components/SettingsModal.vue'
import GoToLine from '@/components/GoToLine.vue'
import ToastContainer from '@/components/ToastContainer.vue'
import { useWorkspaceStore } from '@/stores/workspace'
import { useTabsStore } from '@/stores/tabs'
import { useSettingsStore } from '@/stores/settings'
import { usePaletteStore } from '@/stores/palette'
import { useToastStore } from '@/stores/toast'
import { api } from '@/services/api'
import type { SidebarPanel } from '@/types'

const workspace = useWorkspaceStore()
const tabs = useTabsStore()
const settings = useSettingsStore()
const palette = usePaletteStore()
const toast = useToastStore()

const activePanel = ref<SidebarPanel>('files')
const sidebarVisible = ref(true)
const settingsOpen = ref(false)
const goToLineOpen = ref(false)

const hasTabs = computed(() => tabs.tabs.length > 0)

// ===== Global keyboard shortcuts =====
function onKeydown(e: KeyboardEvent) {
  const mod = e.ctrlKey || e.metaKey

  // Ctrl+S — save
  if (mod && e.key.toLowerCase() === 's' && !e.shiftKey) {
    e.preventDefault()
    if (tabs.activeTab) {
      tabs.saveTab(tabs.activeId!).then(() => toast.success('已保存')).catch(err => toast.error('保存失败: ' + err.message))
    }
    return
  }

  // Ctrl+Shift+S — save all
  if (mod && e.shiftKey && e.key.toLowerCase() === 's') {
    e.preventDefault()
    tabs.saveAll().then(() => toast.success('全部已保存')).catch(err => toast.error('保存失败: ' + err.message))
    return
  }

  // Ctrl+W — close active tab
  if (mod && !e.shiftKey && e.key.toLowerCase() === 'w') {
    e.preventDefault()
    if (tabs.activeId) {
      tabs.closeTab(tabs.activeId)
    }
    return
  }

  // Ctrl+Shift+T — reopen closed tab
  if (mod && e.shiftKey && e.key.toLowerCase() === 't') {
    e.preventDefault()
    tabs.reopenClosed().catch(err => toast.error('重开失败: ' + err.message))
    return
  }

  // Ctrl+O — open directory
  if (mod && !e.shiftKey && e.key.toLowerCase() === 'o') {
    e.preventDefault()
    workspace.openDirectory().then(ok => {
      if (!ok) toast.warning('未选择目录')
    }).catch(err => toast.error('打开失败: ' + err.message))
    return
  }

  // Ctrl+P — quick open (file mode)
  if (mod && !e.shiftKey && e.key.toLowerCase() === 'p') {
    e.preventDefault()
    palette.openPalette('file')
    return
  }

  // Ctrl+Shift+P — command palette
  if (mod && e.shiftKey && e.key.toLowerCase() === 'p') {
    e.preventDefault()
    palette.openPalette('command')
    return
  }

  // Ctrl+B — toggle sidebar
  if (mod && e.key.toLowerCase() === 'b') {
    e.preventDefault()
    sidebarVisible.value = !sidebarVisible.value
    return
  }

  // Ctrl+Shift+F — workspace search
  if (mod && e.shiftKey && e.key.toLowerCase() === 'f') {
    e.preventDefault()
    activePanel.value = 'search'
    sidebarVisible.value = true
    return
  }

  // Ctrl+G — go to line (only when a tab is open)
  if (mod && !e.shiftKey && e.key.toLowerCase() === 'g') {
    e.preventDefault()
    if (tabs.activeTab) goToLineOpen.value = true
    return
  }

  // Ctrl+, — settings
  if (mod && e.key === ',') {
    e.preventDefault()
    settingsOpen.value = true
    return
  }

  // Ctrl+Tab / Ctrl+Shift+Tab — cycle tabs
  if (mod && e.key === 'Tab') {
    e.preventDefault()
    if (tabs.tabs.length < 2) return
    const i = tabs.tabs.findIndex(t => t.id === tabs.activeId)
    const n = (i + (e.shiftKey ? -1 : 1) + tabs.tabs.length) % tabs.tabs.length
    tabs.activateTab(tabs.tabs[n].id)
    return
  }

  // Escape — close palette/settings/goto
  if (e.key === 'Escape') {
    if (palette.open) palette.closePalette()
    else if (settingsOpen.value) settingsOpen.value = false
    else if (goToLineOpen.value) goToLineOpen.value = false
    return
  }
}

// ===== Handle window close (from Wails OnBeforeClose) =====
async function handleBeforeClose() {
  if (tabs.hasUnsavedChanges) {
    const dirtyCount = tabs.tabs.filter(t => t.dirty).length
    const confirmed = window.confirm(`${dirtyCount} 个文件有未保存的修改。确定要关闭吗？`)
    if (!confirmed) return
  }
  tabs.stopPolling()
  api.quitApp()
}

// ===== Handle file drag-and-drop =====
function handleFileDrop(_x: number, _y: number, paths: string[]) {
  for (const p of paths) {
    tabs.openFile(p).catch(err => toast.error(`打开失败: ${err.message}`))
  }
}

// ===== Register global commands =====
function registerCommands() {
  palette.register({
    id: 'file.open-dir',
    label: '打开目录',
    shortcut: 'Ctrl+O',
    category: '文件',
    action: async () => {
      const ok = await workspace.openDirectory()
      if (!ok) toast.warning('未选择目录')
    },
  })
  palette.register({
    id: 'file.save',
    label: '保存文件',
    shortcut: 'Ctrl+S',
    category: '文件',
    action: async () => {
      if (tabs.activeTab) {
        await tabs.saveTab(tabs.activeId!)
        toast.success('已保存')
      }
    },
  })
  palette.register({
    id: 'file.save-all',
    label: '保存全部',
    shortcut: 'Ctrl+Shift+S',
    category: '文件',
    action: async () => {
      await tabs.saveAll()
      toast.success('全部已保存')
    },
  })
  palette.register({
    id: 'file.close-tab',
    label: '关闭标签',
    shortcut: 'Ctrl+W',
    category: '文件',
    action: () => {
      if (tabs.activeId) tabs.closeTab(tabs.activeId)
    },
  })
  palette.register({
    id: 'file.reopen-closed',
    label: '重新打开已关闭标签',
    shortcut: 'Ctrl+Shift+T',
    category: '文件',
    action: () => tabs.reopenClosed(),
  })
  palette.register({
    id: 'view.toggle-sidebar',
    label: '切换侧栏',
    shortcut: 'Ctrl+B',
    category: '视图',
    action: () => { sidebarVisible.value = !sidebarVisible.value },
  })
  palette.register({
    id: 'search.workspace',
    label: '在工作区中搜索',
    shortcut: 'Ctrl+Shift+F',
    category: '搜索',
    action: () => {
      activePanel.value = 'search'
      sidebarVisible.value = true
    },
  })
  palette.register({
    id: 'goto.line',
    label: '跳转到行',
    shortcut: 'Ctrl+G',
    category: '导航',
    action: () => { if (tabs.activeTab) goToLineOpen.value = true },
  })
  palette.register({
    id: 'view.theme-dark',
    label: '切换暗色主题',
    category: '视图',
    action: () => settings.setTheme('dark'),
  })
  palette.register({
    id: 'view.theme-light',
    label: '切换亮色主题',
    category: '视图',
    action: () => settings.setTheme('light'),
  })
  palette.register({
    id: 'view.theme-system',
    label: '跟随系统主题',
    category: '视图',
    action: () => settings.setTheme('system'),
  })
  palette.register({
    id: 'app.settings',
    label: '打开设置',
    shortcut: 'Ctrl+,',
    category: '应用',
    action: () => { settingsOpen.value = true },
  })
}

// ===== Lifecycle =====
let offBeforeClose: (() => void) | null = null

onMounted(async () => {
  document.addEventListener('keydown', onKeydown)
  offBeforeClose = EventsOn('app:before-close', handleBeforeClose)

  // Set up drag-and-drop
  try {
    OnFileDrop(handleFileDrop, false)
  } catch {
    // OnFileDrop might not be available in dev mode
  }

  registerCommands()
  settings.applyTheme()

  // Restore last workspace + open tabs (session persistence).
  // The workspace store initializes root/rootName from localStorage on
  // construction; we just need to tell the Go backend about it, then reopen
  // the persisted file tabs.
  if (workspace.root) {
    try {
      await api.setRoot(workspace.root)
    } catch {
      // Root may no longer exist (external deletion/move); clear it.
      workspace.clear()
    }
  }

  // Restore session tabs after the view is ready. Defer one tick so
  // EditorView's onMounted (which registers the shared view) runs first.
  await nextTick()
  if (workspace.root) {
    tabs.restoreSession().catch(() => { /* ignore — files may be gone */ })
  }

  tabs.startPolling()
})

onUnmounted(() => {
  document.removeEventListener('keydown', onKeydown)
  if (offBeforeClose) offBeforeClose()
  tabs.stopPolling()
  try { OnFileDropOff() } catch { /* ignore */ }
})

// Reconfigure editor when settings change
watch(() => settings.settings, () => {
  tabs.applySettings()
}, { deep: true })
</script>

<template>
  <div class="app-layout" @contextmenu.prevent>
    <TitleBar />
    <div class="app-body">
      <ActivityBar
        v-model:panel="activePanel"
        v-model:sidebarVisible="sidebarVisible"
        @open-settings="settingsOpen = true"
      />
      <Sidebar
        v-show="sidebarVisible"
        :panel="activePanel"
      />
      <div class="editor-pane" :class="{ 'no-tab': !hasTabs }">
        <TabBar />
        <EditorView />
        <Transition name="fade">
          <div v-if="!hasTabs" class="empty-state">
            <div class="empty-icon">
              <svg width="56" height="56" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2">
                <path d="M3 7v12a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1h-9l-2-3H4a1 1 0 0 0-1 1z"/>
              </svg>
            </div>
            <p class="empty-title">KKCode</p>
            <p class="empty-hint">打开目录后选择文件，或拖拽文件到窗口</p>
            <div class="empty-shortcuts">
              <kbd>Ctrl+O</kbd> 打开目录
              <kbd>Ctrl+P</kbd> 快速打开
              <kbd>Ctrl+Shift+P</kbd> 命令面板
            </div>
          </div>
        </Transition>
      </div>
    </div>
    <StatusBar />
    <CommandPalette />
    <SettingsModal v-if="settingsOpen" @close="settingsOpen = false" />
    <GoToLine v-if="goToLineOpen" @close="goToLineOpen = false" />
    <ToastContainer />
  </div>
</template>

<style scoped>
.app-layout {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

.app-body {
  flex: 1;
  display: flex;
  min-height: 0;
}

.editor-pane {
  flex: 1;
  display: flex;
  flex-direction: column;
  min-width: 0;
  position: relative;
  background: var(--editor-bg);
}

/* When no tab is open, block all pointer events to the editor host so the
   empty state can't be clicked through to the CodeMirror instance behind it. */
.editor-pane.no-tab :deep(.editor-host) {
  pointer-events: none;
}

.empty-state {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  color: var(--ink-faint);
  /* Must be auto (not none) so clicks land here instead of passing through
     to the CodeMirror editor, which would let the user type into the empty
     welcome screen. */
  pointer-events: auto;
}

.empty-icon {
  color: var(--ink-faint);
  margin-bottom: var(--space-3);
  opacity: 0.6;
}

.empty-title {
  font-size: 20px;
  font-weight: 600;
  color: var(--ink-dim);
  letter-spacing: -0.02em;
}

.empty-hint {
  font-size: var(--font-size-ui);
  color: var(--ink-faint);
}

.empty-shortcuts {
  display: flex;
  gap: var(--space-6);
  margin-top: var(--space-5);
  font-size: var(--font-size-sm);
  color: var(--ink-faint);
  align-items: center;
}

.empty-shortcuts kbd {
  display: inline-block;
  padding: 2px 6px;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  font-family: var(--font-mono);
  font-size: var(--font-size-xs);
  color: var(--ink-dim);
  margin-right: var(--space-2);
}

.fade-enter-active, .fade-leave-active {
  transition: opacity var(--duration-normal) var(--ease-out-quart);
}
.fade-enter-from, .fade-leave-to {
  opacity: 0;
}
</style>
