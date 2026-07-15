<script setup lang="ts">
/**
 * Command Palette — top-center overlay, keyboard-first.
 *
 * Two modes:
 *  - file (Ctrl+P): fuzzy-search all files in workspace via WalkFiles API.
 *  - command (Ctrl+Shift+P): fuzzy-search registered commands.
 *
 * Typing '>' at the start switches file mode → command mode (VSCode convention).
 * ArrowUp/Down navigates, Enter executes, Esc closes.
 */
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { Search, FileText, Command as CmdIcon, CornerDownLeft } from 'lucide-vue-next'
import { usePaletteStore } from '@/stores/palette'
import { useTabsStore } from '@/stores/tabs'
import { useWorkspaceStore } from '@/stores/workspace'
import { useToastStore } from '@/stores/toast'
import { api } from '@/services/api'
import { fuzzyRank, type SearchableItem } from '@/utils/match'
import { extColor } from '@/utils/path'
import type { Command } from '@/types'

interface FileEntry extends SearchableItem {
  path: string // absolute
  payload: string
}

interface CmdEntry extends SearchableItem {
  payload: Command
}

const palette = usePaletteStore()
const tabs = useTabsStore()
const workspace = useWorkspaceStore()
const toast = useToastStore()

const inputEl = ref<HTMLInputElement | null>(null)
const listEl = ref<HTMLElement | null>(null)
const selectedIndex = ref(0)

// File cache
const fileCache = ref<FileEntry[]>([])
const fileCacheRoot = ref('')
let fileCachePromise: Promise<void> | null = null

async function ensureFileCache(): Promise<void> {
  if (!workspace.root) {
    fileCache.value = []
    return
  }
  if (fileCacheRoot.value === workspace.root && fileCache.value.length > 0) return
  if (fileCachePromise) return fileCachePromise
  fileCachePromise = (async () => {
    try {
      const nodes = await api.walkFiles()
      fileCache.value = nodes.map(n => ({
        key: n.Path,
        label: n.Name,
        path: n.Path,
        payload: n.Path,
      }))
      fileCacheRoot.value = workspace.root
    } catch (e) {
      toast.error(`加载文件列表失败: ${(e as Error).message}`)
      fileCache.value = []
    } finally {
      fileCachePromise = null
    }
  })()
  return fileCachePromise
}

// Sync effective mode + query. Support '>' prefix to switch file→command.
const effectiveMode = computed<'file' | 'command'>(() => {
  if (palette.mode === 'command') return 'command'
  if (palette.query.startsWith('>')) return 'command'
  return 'file'
})

const effectiveQuery = computed(() => {
  if (palette.query.startsWith('>')) return palette.query.slice(1).trim()
  return palette.query.trim()
})

interface ResultRow {
  key: string
  label: string
  indices: number[]
  detail?: string
  shortcut?: string
  category?: string
  isCommand: boolean
  payload: unknown
}

const results = computed<ResultRow[]>(() => {
  const q = effectiveQuery.value

  if (effectiveMode.value === 'command') {
    const cmds: CmdEntry[] = palette.commands.map(c => ({
      key: c.id,
      label: c.label,
      shortcut: c.shortcut,
      category: c.category,
      payload: c,
    }))
    if (!q) {
      // No query: show all, sorted by category then label
      return cmds
        .sort((a, b) => (a.category || '').localeCompare(b.category || '') || a.label.localeCompare(b.label))
        .slice(0, 50)
        .map(item => ({
          key: item.key,
          label: item.label,
          indices: [] as number[],
          shortcut: item.shortcut,
          category: item.category,
          isCommand: true,
          payload: item.payload,
        }))
    }
    // Single fuzzy pass via fuzzyRank (filter + sort + cap in one go)
    return fuzzyRank(q, cmds, 50).map(r => ({
      key: r.item.key,
      label: r.item.label,
      indices: r.indices,
      shortcut: r.item.shortcut,
      category: r.item.category,
      isCommand: true,
      payload: r.item.payload,
    }))
  }

  // File mode
  if (!q) {
    return fileCache.value.slice(0, 50).map(f => ({
      key: f.key,
      label: f.label,
      indices: [] as number[],
      isCommand: false,
      payload: f.payload,
    }))
  }
  return fuzzyRank(q, fileCache.value, 50).map(r => ({
    key: r.item.key,
    label: r.item.label,
    indices: r.indices,
    isCommand: false,
    payload: r.item.payload,
  }))
})

// Reset selection when results change
watch(results, () => {
  selectedIndex.value = 0
  nextTick(scrollSelectedIntoView)
})

// When palette opens, focus input and ensure file cache for file mode
watch(() => palette.open, async (open) => {
  if (open) {
    selectedIndex.value = 0
    await nextTick()
    inputEl.value?.focus()
    if (palette.mode === 'file') {
      ensureFileCache()
    }
  }
})

watch(() => palette.mode, (m) => {
  if (m === 'file' && palette.open) {
    ensureFileCache()
  }
})

function onInput(e: Event) {
  palette.query = (e.target as HTMLInputElement).value
  selectedIndex.value = 0
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (results.value.length === 0) return
    selectedIndex.value = (selectedIndex.value + 1) % results.value.length
    nextTick(scrollSelectedIntoView)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (results.value.length === 0) return
    selectedIndex.value = (selectedIndex.value - 1 + results.value.length) % results.value.length
    nextTick(scrollSelectedIntoView)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    executeSelected()
  } else if (e.key === 'Escape') {
    e.preventDefault()
    palette.closePalette()
  }
}

function executeSelected() {
  const row = results.value[selectedIndex.value]
  if (!row) return
  executeRow(row)
}

async function executeRow(row: ResultRow) {
  palette.closePalette()
  // Defer to avoid the input losing focus mid-dispatch
  await nextTick()
  if (row.isCommand) {
    const cmd = row.payload as Command
    try {
      await cmd.action()
    } catch (e) {
      toast.error(`命令执行失败: ${(e as Error).message}`)
    }
  } else {
    const path = row.payload as string
    try {
      await tabs.openFile(path)
    } catch (e) {
      toast.error(`打开失败: ${(e as Error).message}`)
    }
  }
}

function selectRow(i: number) {
  selectedIndex.value = i
}

function scrollSelectedIntoView() {
  const el = listEl.value?.querySelector<HTMLElement>(`.pa-row[data-idx="${selectedIndex.value}"]`)
  el?.scrollIntoView({ block: 'nearest' })
}

function onBackdropClick() {
  palette.closePalette()
}

// Highlight matched characters in label
function highlightParts(label: string, indices: number[]): { text: string; match: boolean }[] {
  if (!indices.length) return [{ text: label, match: false }]
  const set = new Set(indices)
  const parts: { text: string; match: boolean }[] = []
  let buf = ''
  let bufMatch = set.has(0)
  for (let i = 0; i < label.length; i++) {
    const m = set.has(i)
    if (m === bufMatch) {
      buf += label[i]
    } else {
      parts.push({ text: buf, match: bufMatch })
      buf = label[i]
      bufMatch = m
    }
  }
  if (buf) parts.push({ text: buf, match: bufMatch })
  return parts
}

// Global Escape handler (in case input not focused)
function onDocKeydown(e: KeyboardEvent) {
  if (!palette.open) return
  if (e.key === 'Escape') {
    e.preventDefault()
    palette.closePalette()
  }
}

onMounted(() => document.addEventListener('keydown', onDocKeydown))
onBeforeUnmount(() => document.removeEventListener('keydown', onDocKeydown))

const modeLabel = computed(() => effectiveMode.value === 'command' ? '命令' : '文件')
</script>

<template>
  <Transition name="pa-fade">
    <div v-if="palette.open" class="pa-backdrop" @mousedown="onBackdropClick">
      <div class="pa-panel" @mousedown.stop @keydown="onKeydown">
        <div class="pa-input-row">
          <span class="pa-mode-badge" :class="{ cmd: effectiveMode === 'command' }">
            {{ modeLabel }}
          </span>
          <input
            ref="inputEl"
            class="pa-input"
            :value="palette.query"
            @input="onInput"
            :placeholder="effectiveMode === 'command' ? '输入命令名…' : '输入文件名…（> 切换到命令）'"
            spellcheck="false"
            autocomplete="off"
          />
          <kbd class="pa-esc-hint">Esc</kbd>
        </div>

        <div v-if="results.length === 0" class="pa-empty">
          <Search :size="18" />
          <span>{{ effectiveQuery ? '无匹配结果' : (effectiveMode === 'file' ? '输入以搜索文件' : '输入以搜索命令') }}</span>
        </div>

        <div v-else class="pa-list" ref="listEl">
          <button
            v-for="(row, i) in results.slice(0, 50)"
            :key="row.key"
            :data-idx="i"
            class="pa-row"
            :class="{ active: i === selectedIndex, cmd: row.isCommand }"
            @mouseenter="selectRow(i)"
            @click="executeRow(row)"
          >
            <span class="pa-row-icon">
              <CmdIcon v-if="row.isCommand" :size="15" />
              <FileText v-else :size="15" :style="{ color: extColor(row.label) }" />
            </span>
            <span class="pa-row-label">
              <template v-for="(part, pi) in highlightParts(row.label, row.indices)" :key="pi">
                <mark v-if="part.match" class="pa-mark">{{ part.text }}</mark>
                <template v-else>{{ part.text }}</template>
              </template>
            </span>
            <span v-if="row.category" class="pa-row-category">{{ row.category }}</span>
            <span v-if="row.shortcut" class="pa-row-shortcut">{{ row.shortcut }}</span>
            <CornerDownLeft v-if="i === selectedIndex" :size="13" class="pa-enter-hint" />
          </button>
        </div>

        <div class="pa-footer">
          <span><kbd>↑</kbd><kbd>↓</kbd> 导航</span>
          <span><kbd>↵</kbd> 选择</span>
          <span><kbd>Esc</kbd> 关闭</span>
          <span class="pa-footer-spacer" />
          <span v-if="effectiveMode === 'file' && fileCache.length" class="pa-count">{{ fileCache.length }} 文件</span>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.pa-backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--z-command-palette);
  background: var(--overlay);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding-top: 80px;
}

.pa-panel {
  width: 600px;
  max-width: calc(100vw - 64px);
  max-height: calc(100vh - 160px);
  display: flex;
  flex-direction: column;
  background: var(--surface-2);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-xl);
  overflow: hidden;
  animation: paIn var(--duration-normal) var(--ease-out-quart);
  transform-origin: top center;
}

@keyframes paIn {
  from { opacity: 0; transform: translateY(-8px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.pa-input-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  border-bottom: 1px solid var(--border-weak);
}

.pa-mode-badge {
  flex: 0 0 auto;
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-xs);
  font-weight: 600;
  background: var(--accent-ghost);
  color: var(--accent);
  letter-spacing: 0.02em;
}
.pa-mode-badge.cmd {
  background: var(--surface-active);
  color: var(--ink-dim);
}

.pa-input {
  flex: 1;
  background: transparent;
  border: none;
  outline: none;
  color: var(--ink);
  font-size: 15px;
  font-family: var(--font-ui);
}
.pa-input::placeholder {
  color: var(--ink-faint);
}

.pa-esc-hint {
  flex: 0 0 auto;
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  background: var(--surface);
  border: 1px solid var(--border);
  font-family: var(--font-mono);
  font-size: var(--font-size-xs);
  color: var(--ink-faint);
}

.pa-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--space-3);
  padding: var(--space-10) var(--space-5);
  color: var(--ink-faint);
  font-size: var(--font-size-ui);
}

.pa-list {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-2);
  min-height: 0;
}

.pa-row {
  width: 100%;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-radius: var(--radius-md);
  color: var(--ink);
  font-size: var(--font-size-ui);
  text-align: left;
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-out-quart);
}

.pa-row.active {
  background: var(--accent-ghost);
}

.pa-row-icon {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  color: var(--ink-faint);
}
.pa-row.active .pa-row-icon {
  color: var(--accent);
}

.pa-row-label {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: var(--font-size-sm);
}

.pa-row.cmd .pa-row-label {
  font-family: var(--font-ui);
  font-size: var(--font-size-ui);
}

.pa-mark {
  background: transparent;
  color: var(--accent);
  font-weight: 600;
}

.pa-row-category {
  flex: 0 0 auto;
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  background: var(--surface);
  font-size: var(--font-size-xs);
  color: var(--ink-faint);
}

.pa-row-shortcut {
  flex: 0 0 auto;
  font-family: var(--font-mono);
  font-size: var(--font-size-xs);
  color: var(--ink-faint);
}

.pa-enter-hint {
  flex: 0 0 auto;
  color: var(--accent);
  opacity: 0.7;
}

.pa-footer {
  display: flex;
  align-items: center;
  gap: var(--space-5);
  padding: var(--space-3) var(--space-5);
  border-top: 1px solid var(--border-weak);
  font-size: var(--font-size-xs);
  color: var(--ink-faint);
}

.pa-footer kbd {
  display: inline-block;
  padding: 1px 5px;
  margin-right: 2px;
  border-radius: var(--radius-sm);
  background: var(--surface);
  border: 1px solid var(--border);
  font-family: var(--font-mono);
  font-size: 10px;
}

.pa-footer-spacer {
  flex: 1;
}

.pa-count {
  font-family: var(--font-mono);
}

.pa-fade-enter-active, .pa-fade-leave-active {
  transition: opacity var(--duration-fast) var(--ease-out-quart);
}
.pa-fade-enter-from, .pa-fade-leave-to {
  opacity: 0;
}
</style>
