<script setup lang="ts">
import { Files, Search, Settings } from 'lucide-vue-next'
import type { SidebarPanel } from '@/types'

const props = defineProps<{
  panel: SidebarPanel
  sidebarVisible: boolean
}>()

const emit = defineEmits<{
  'update:panel': [value: SidebarPanel]
  'update:sidebarVisible': [value: boolean]
  'open-settings': []
}>()

function selectPanel(p: SidebarPanel) {
  if (props.panel === p && props.sidebarVisible) {
    // Same panel clicked — toggle sidebar
    emit('update:sidebarVisible', false)
  } else {
    emit('update:panel', p)
    emit('update:sidebarVisible', true)
  }
}
</script>

<template>
  <div class="activity-bar">
    <button
      class="act-btn"
      :class="{ active: panel === 'files' && sidebarVisible }"
      title="文件资源管理器"
      @click="selectPanel('files')"
    >
      <Files :size="20" />
    </button>
    <button
      class="act-btn"
      :class="{ active: panel === 'search' && sidebarVisible }"
      title="搜索"
      @click="selectPanel('search')"
    >
      <Search :size="20" />
    </button>
    <div class="act-spacer" />
    <button
      class="act-btn"
      title="设置"
      @click="emit('open-settings')"
    >
      <Settings :size="20" />
    </button>
  </div>
</template>

<style scoped>
.activity-bar {
  width: var(--activitybar-w);
  flex: 0 0 var(--activitybar-w);
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: var(--space-4) 0;
  gap: var(--space-2);
  background: var(--bg-elevated);
  border-right: 1px solid var(--border-weak);
  z-index: var(--z-sidebar);
}

.act-btn {
  width: 36px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-md);
  color: var(--ink-faint);
  position: relative;
  transition: color var(--duration-fast) var(--ease-out-quart),
              background-color var(--duration-fast) var(--ease-out-quart);
}

.act-btn:hover {
  color: var(--ink-dim);
  background: var(--surface-2);
}

.act-btn.active {
  color: var(--ink);
}

.act-btn.active::before {
  content: '';
  position: absolute;
  left: -8px;
  top: 50%;
  transform: translateY(-50%);
  width: 3px;
  height: 20px;
  background: var(--accent);
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
}

.act-spacer {
  flex: 1;
}
</style>
