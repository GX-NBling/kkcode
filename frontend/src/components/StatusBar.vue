<script setup lang="ts">
import { computed } from 'vue'
import { useTabsStore } from '@/stores/tabs'
import { useWorkspaceStore } from '@/stores/workspace'
import { langNameFromPath } from '@/services/language'
import { Circle, AlertCircle } from 'lucide-vue-next'

const tabs = useTabsStore()
const workspace = useWorkspaceStore()

const dirtyCount = computed(() => tabs.tabs.filter(t => t.dirty).length)
const langName = computed(() => tabs.activeTab ? langNameFromPath(tabs.activeTab.path) : '')
const lineEnd = computed(() => {
  if (!tabs.activeTab) return ''
  return tabs.activeTab.lineEnd === '\r\n' ? 'CRLF' : 'LF'
})
</script>

<template>
  <div class="status-bar">
    <div class="status-left">
      <span v-if="dirtyCount > 0" class="status-item warn">
        <Circle :size="10" fill="currentColor" />
        {{ dirtyCount }} 未保存
      </span>
      <span v-if="tabs.activeTab?.hasExternalChange" class="status-item warn">
        <AlertCircle :size="12" />
        文件已被外部修改
      </span>
      <span v-if="tabs.activeTab?.readOnly" class="status-item">只读</span>
    </div>
    <div class="status-right">
      <span v-if="tabs.activeTab" class="status-item">
        Ln {{ tabs.activeTab.cursorPos.line }}, Col {{ tabs.activeTab.cursorPos.col }}
      </span>
      <span v-if="tabs.activeTab" class="status-item">{{ lineEnd }}</span>
      <span v-if="tabs.activeTab" class="status-item">UTF-8</span>
      <span v-if="tabs.activeTab" class="status-item">{{ langName }}</span>
      <span v-if="workspace.root" class="status-item">{{ workspace.rootName }}</span>
    </div>
  </div>
</template>

<style scoped>
.status-bar {
  height: var(--statusbar-h);
  flex: 0 0 var(--statusbar-h);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 var(--space-5);
  background: var(--bg-elevated);
  color: var(--ink-dim);
  border-top: 1px solid var(--border-weak);
  font-size: var(--font-size-xs);
  z-index: var(--z-statusbar);
}

.status-left,
.status-right {
  display: flex;
  align-items: center;
  gap: var(--space-5);
}

.status-item {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  opacity: 0.9;
  white-space: nowrap;
}

.status-item.warn {
  color: var(--warning);
  opacity: 1;
  font-weight: 500;
}
</style>
