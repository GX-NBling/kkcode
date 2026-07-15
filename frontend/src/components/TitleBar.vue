<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { WindowMinimise, WindowToggleMaximise, WindowIsMaximised } from '../../wailsjs/runtime/runtime'
import { api } from '@/services/api'
import { useTabsStore } from '@/stores/tabs'
import { Minus, Square, X } from 'lucide-vue-next'

const tabs = useTabsStore()
const isMaximised = ref(false)

function handleClose() {
  if (tabs.hasUnsavedChanges) {
    const dirtyCount = tabs.tabs.filter(t => t.dirty).length
    if (!window.confirm(`${dirtyCount} 个文件有未保存的修改。确定要关闭吗？`)) return
  }
  tabs.stopPolling()
  // Go-side QuitApp sets the quitting flag so OnBeforeClose returns false
  // (allow close), then calls runtime.Quit. This avoids the close-loop where
  // runtime.Quit triggers OnBeforeClose which blocks the close.
  api.quitApp()
}

function handleMinimise() {
  WindowMinimise()
}

async function handleToggleMax() {
  const wasMax = isMaximised.value
  WindowToggleMaximise()
  // WindowToggleMaximise is fire-and-forget; the native state change is async.
  // Poll a few times until the state flips from the previous value.
  for (let i = 0; i < 10; i++) {
    await new Promise(r => setTimeout(r, 30))
    const now = await WindowIsMaximised()
    isMaximised.value = now
    if (now !== wasMax) break
  }
}

// Sync maximise state on window resize (covers restore/maximise via OS
// controls like Aero Snap, double-click titlebar, etc.)
async function syncMaxState() {
  isMaximised.value = await WindowIsMaximised()
}

onMounted(async () => {
  isMaximised.value = await WindowIsMaximised()
  window.addEventListener('resize', syncMaxState)
})

onUnmounted(() => {
  window.removeEventListener('resize', syncMaxState)
})
</script>

<template>
  <div class="titlebar">
    <div class="titlebar-left drag-region">
      <div class="app-brand no-drag">KKCode</div>
    </div>
    <div class="titlebar-center drag-region">
      <span v-if="tabs.activeTab" class="active-file">
        {{ tabs.activeTab.name }}<span v-if="tabs.activeTab.dirty" class="dirty-dot">●</span>
      </span>
    </div>
    <div class="titlebar-right no-drag">
      <button class="win-btn" title="最小化" @click="handleMinimise">
        <Minus :size="14" />
      </button>
      <button class="win-btn" title="最大化/还原" @click="handleToggleMax">
        <Square v-if="!isMaximised" :size="12" />
        <svg v-else width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor" stroke-width="1">
          <rect x="0.5" y="2.5" width="6" height="6"/>
          <rect x="4" y="0" width="6" height="6"/>
        </svg>
      </button>
      <button class="win-btn win-close" title="关闭" @click="handleClose">
        <X :size="14" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.titlebar {
  height: var(--titlebar-h);
  flex: 0 0 var(--titlebar-h);
  display: flex;
  align-items: center;
  background: var(--bg-elevated);
  border-bottom: 1px solid var(--border-weak);
  z-index: var(--z-titlebar);
  user-select: none;
}

.titlebar-left,
.titlebar-center {
  display: flex;
  align-items: center;
  height: 100%;
}

.titlebar-left {
  padding-left: var(--space-5);
}

.app-brand {
  font-size: var(--font-size-ui);
  font-weight: 600;
  color: var(--ink);
  letter-spacing: -0.01em;
}

.titlebar-center {
  flex: 1;
  justify-content: center;
  font-size: var(--font-size-sm);
  color: var(--ink-dim);
}

.active-file {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.dirty-dot {
  color: var(--accent);
  font-size: 10px;
}

.titlebar-right {
  display: flex;
  align-items: center;
  height: 100%;
}

.win-btn {
  width: 46px;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-dim);
  transition: background-color var(--duration-fast) var(--ease-out-quart),
              color var(--duration-fast) var(--ease-out-quart);
}

.win-btn:hover {
  background: var(--surface-hover);
  color: var(--ink);
}

.win-close:hover {
  background: var(--danger);
  color: #fff;
}

/* Wails drag region */
.drag-region {
  --wails-draggable: drag;
  -webkit-app-region: drag;
}

.no-drag {
  --wails-draggable: no-drag;
  -webkit-app-region: no-drag;
}
</style>
