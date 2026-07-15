<script setup lang="ts">
import { computed } from 'vue'
import FileTree from '@/components/FileTree.vue'
import SearchPanel from '@/components/SearchPanel.vue'
import type { SidebarPanel } from '@/types'

const props = defineProps<{
  panel: SidebarPanel
}>()

const panelTitle = computed(() => {
  switch (props.panel) {
    case 'files': return '资源管理器'
    case 'search': return '搜索'
    default: return ''
  }
})
</script>

<template>
  <div class="sidebar">
    <div class="sidebar-header">
      <span class="sidebar-title">{{ panelTitle }}</span>
    </div>
    <div class="sidebar-body">
      <FileTree v-if="panel === 'files'" />
      <SearchPanel v-else-if="panel === 'search'" />
    </div>
  </div>
</template>

<style scoped>
.sidebar {
  width: var(--sidebar-w);
  flex: 0 0 var(--sidebar-w);
  display: flex;
  flex-direction: column;
  background: var(--bg-elevated);
  border-right: 1px solid var(--border-weak);
  overflow: hidden;
  z-index: var(--z-sidebar);
}

.sidebar-header {
  height: var(--tabbar-h);
  flex: 0 0 var(--tabbar-h);
  display: flex;
  align-items: center;
  padding: 0 var(--space-5);
  border-bottom: 1px solid var(--border-weak);
}

.sidebar-title {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--ink-dim);
}

.sidebar-body {
  flex: 1;
  overflow: auto;
}
</style>
