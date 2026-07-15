<script setup lang="ts">
import { ref, computed, nextTick } from 'vue'
import { useTabsStore } from '@/stores/tabs'
import { useToastStore } from '@/stores/toast'
import ContextMenu from '@/components/ContextMenu.vue'
import type { ContextMenuItem } from '@/types'
import { extColor } from '@/utils/path'

const tabs = useTabsStore()
const toast = useToastStore()

// Context menu state
const menuOpen = ref(false)
const menuX = ref(0)
const menuY = ref(0)
const menuTabId = ref<string | null>(null)

const scroller = ref<HTMLElement | null>(null)

const activeId = computed(() => tabs.activeId)

function onActivate(id: string) {
  tabs.activateTab(id)
}

async function onClose(id: string, e: MouseEvent) {
  e.stopPropagation()
  const ok = await tabs.closeTab(id)
  if (!ok) return
}

async function onCloseMiddle(id: string, e: MouseEvent) {
  // Middle-click closes the tab
  e.preventDefault()
  e.stopPropagation()
  const ok = await tabs.closeTab(id)
  if (!ok) return
}

function onContextMenu(e: MouseEvent, id: string) {
  e.preventDefault()
  e.stopPropagation()
  menuTabId.value = id
  menuX.value = e.clientX
  menuY.value = e.clientY
  menuOpen.value = true
}

function buildMenuItems(): ContextMenuItem[] {
  const id = menuTabId.value
  if (!id) return []
  const idx = tabs.tabs.findIndex(t => t.id === id)
  const hasRight = idx >= 0 && idx < tabs.tabs.length - 1
  const hasOthers = tabs.tabs.length > 1
  return [
    { label: '关闭', shortcut: 'Ctrl+W', action: () => { tabs.closeTab(id) } },
    { label: '关闭其他', disabled: !hasOthers, action: () => { tabs.closeOthers(id) } },
    { label: '关闭右侧', disabled: !hasRight, action: () => { tabs.closeToRight(id) } },
    { label: '', separator: true, action: () => {} },
    { label: '重新打开已关闭标签', shortcut: 'Ctrl+Shift+T', disabled: !tabs.hasReopenable, action: () => { tabs.reopenClosed() } },
    { label: '', separator: true, action: () => {} },
    { label: '复制路径', action: async () => {
      const tab = tabs.tabs.find(t => t.id === id)
      if (tab) {
        try {
          await navigator.clipboard.writeText(tab.path)
          toast.success('路径已复制')
        } catch {
          toast.error('复制失败')
        }
      }
    } },
  ]
}

// Auto-scroll active tab into view
async function scrollActiveIntoView() {
  await nextTick()
  const el = scroller.value?.querySelector<HTMLElement>('.tab.active')
  if (el) {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
}

// Watch active changes via computed + watchEffect-less approach: use a small effect
import { watchEffect } from 'vue'
watchEffect(() => {
  if (activeId.value) scrollActiveIntoView()
})
</script>

<template>
  <div class="tabbar no-drag" ref="scroller">
    <div
      v-for="tab in tabs.tabs"
      :key="tab.id"
      class="tab"
      :class="{ active: tab.id === activeId, dirty: tab.dirty }"
      :title="tab.path"
      @click="onActivate(tab.id)"
      @mousedown.middle="onCloseMiddle(tab.id, $event)"
      @contextmenu="onContextMenu($event, tab.id)"
    >
      <span class="tab-accent" />
      <span class="tab-file-dot" :style="{ color: extColor(tab.name) }">●</span>
      <span class="tab-name">{{ tab.name }}</span>
      <span class="tab-dirty" v-if="tab.dirty" title="未保存" />
      <button
        class="tab-close"
        :title="tab.dirty ? '未保存 — 关闭' : '关闭'"
        @click="onClose(tab.id, $event)"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">
          <path d="M18 6 6 18M6 6l12 12"/>
        </svg>
      </button>
    </div>
    <ContextMenu
      v-if="menuOpen"
      :items="buildMenuItems()"
      :x="menuX"
      :y="menuY"
      @close="menuOpen = false"
    />
  </div>
</template>

<style scoped>
.tabbar {
  height: var(--tabbar-h);
  flex: 0 0 var(--tabbar-h);
  display: flex;
  align-items: stretch;
  background: var(--bg-elevated);
  border-bottom: 1px solid var(--border-weak);
  overflow-x: auto;
  overflow-y: hidden;
  scrollbar-width: thin;
  z-index: var(--z-tabbar);
  user-select: none;
}

.tabbar::-webkit-scrollbar {
  height: 2px;
}
.tabbar::-webkit-scrollbar-thumb {
  background: var(--border);
}

.tab {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 120px;
  max-width: 220px;
  padding: 0 var(--space-3) 0 var(--space-4);
  border-right: 1px solid var(--border-weak);
  color: var(--ink-faint);
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-out-quart),
              color var(--duration-fast) var(--ease-out-quart);
}

.tab:hover {
  background: var(--surface-hover);
  color: var(--ink-dim);
}

.tab.active {
  background: var(--editor-bg);
  color: var(--ink);
}

/* Top accent stripe — Zed style */
.tab-accent {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: var(--accent);
  opacity: 0;
  transition: opacity var(--duration-fast) var(--ease-out-quart);
}
.tab.active .tab-accent {
  opacity: 1;
}

.tab-file-dot {
  font-size: 10px;
  line-height: 1;
  flex: 0 0 auto;
  opacity: 0.85;
}

.tab-name {
  flex: 1;
  font-size: var(--font-size-ui);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-family: var(--font-ui);
}

/* Dirty dot — replaces close button on hover interaction */
.tab-dirty {
  width: 8px;
  height: 8px;
  border-radius: var(--radius-full);
  background: var(--ink-faint);
  flex: 0 0 auto;
  margin-right: var(--space-1);
  transition: background-color var(--duration-fast) var(--ease-out-quart);
}
.tab.active .tab-dirty {
  background: var(--accent);
}

.tab-close {
  width: 18px;
  height: 18px;
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  color: var(--ink-faint);
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--duration-fast) var(--ease-out-quart),
              background-color var(--duration-fast) var(--ease-out-quart),
              color var(--duration-fast) var(--ease-out-quart);
}

.tab:hover .tab-close,
.tab.active .tab-close {
  opacity: 0.7;
  pointer-events: auto;
}

.tab-close:hover {
  background: var(--surface-active);
  color: var(--ink);
  opacity: 1;
}

/* When hovering a dirty tab, the dirty dot hides and close button shows */
.tab:hover .tab-dirty {
  display: none;
}
</style>
