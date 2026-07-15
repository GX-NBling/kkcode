<script setup lang="ts">
/**
 * SearchPanel — workspace-wide search, lives in the sidebar.
 *
 * Searches all non-ignored files via the backend SearchInWorkspace API.
 * Results are grouped by file. Clicking a hit opens the file and jumps to
 * the match. Toggles (case / regex / whole-word) match the in-file search
 * panel's visual language.
 *
 * Keyboard:
 *  - Input: Enter opens first hit, ArrowDown focuses first hit, Esc clears.
 *  - Hit: ArrowUp/Down navigates, Enter opens, Esc returns to input.
 */
import { ref, computed, watch, onBeforeUnmount, nextTick } from 'vue'
import { Search, CaseSensitive, Regex, WholeWord, ChevronRight, Loader2 } from 'lucide-vue-next'
import { api } from '@/services/api'
import type { SearchHit, SearchFileResult } from '@/services/api'
import { useWorkspaceStore } from '@/stores/workspace'
import { useTabsStore } from '@/stores/tabs'
import { useToastStore } from '@/stores/toast'

const workspace = useWorkspaceStore()
const tabs = useTabsStore()
const toast = useToastStore()

const query = ref('')
const caseSensitive = ref(false)
const regex = ref(false)
const wholeWord = ref(false)

const inputEl = ref<HTMLInputElement | null>(null)
const listEl = ref<HTMLElement | null>(null)

type State = 'empty' | 'searching' | 'no-results' | 'results'
const state = ref<State>('empty')
const result = ref<{ Files: SearchFileResult[]; Total: number; Truncated: boolean } | null>(null)
const errorMsg = ref('')

// Flat list of all hits for keyboard navigation, plus grouped view for rendering.
// Precomputing both avoids O(n²) findIndex in the template.
interface FlatHit {
  file: SearchFileResult
  hit: SearchHit
  flatIndex: number
}
interface HitWithIndex {
  hit: SearchHit
  flatIndex: number
}
interface FileGroup {
  file: SearchFileResult
  hits: HitWithIndex[]
}

const flatHits = computed<FlatHit[]>(() => {
  if (!result.value) return []
  const out: FlatHit[] = []
  for (const file of result.value.Files) {
    for (const hit of file.Hits) {
      out.push({ file, hit, flatIndex: out.length })
    }
  }
  return out
})

const fileGroups = computed<FileGroup[]>(() => {
  if (!result.value) return []
  const groups: FileGroup[] = []
  let idx = 0
  for (const file of result.value.Files) {
    const hits: HitWithIndex[] = file.Hits.map(hit => ({ hit, flatIndex: idx++ }))
    groups.push({ file, hits })
  }
  return groups
})

const focusedFlatIndex = ref(-1)

// Debounce + stale-request guard
let debounceTimer: ReturnType<typeof setTimeout> | null = null
let searchRequestId = 0

function scheduleSearch() {
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(runSearch, 300)
}

async function runSearch() {
  const q = query.value.trim()
  if (!q) {
    result.value = null
    state.value = 'empty'
    focusedFlatIndex.value = -1
    return
  }
  if (!workspace.root) {
    state.value = 'empty'
    return
  }

  const myId = ++searchRequestId
  state.value = 'searching'
  errorMsg.value = ''

  try {
    const res = await api.searchInWorkspace(q, caseSensitive.value, regex.value, wholeWord.value)
    if (myId !== searchRequestId) return // stale

    result.value = res
    if (res.Total === 0) {
      state.value = 'no-results'
      focusedFlatIndex.value = -1
    } else {
      state.value = 'results'
      focusedFlatIndex.value = 0
    }
  } catch (e) {
    if (myId !== searchRequestId) return
    errorMsg.value = (e as Error).message
    toast.error('搜索失败: ' + errorMsg.value)
    state.value = 'empty'
    result.value = null
  }
}

// Re-search immediately when toggles change (no debounce)
watch([caseSensitive, regex, wholeWord], () => {
  if (query.value.trim()) runSearch()
})

// Clear results when workspace changes
watch(() => workspace.root, () => {
  query.value = ''
  result.value = null
  state.value = 'empty'
  focusedFlatIndex.value = -1
})

function splitHit(hit: SearchHit): { before: string; match: string; after: string } {
  return {
    before: hit.Text.slice(0, hit.MatchStart),
    match: hit.Text.slice(hit.MatchStart, hit.MatchStart + hit.MatchLen),
    after: hit.Text.slice(hit.MatchStart + hit.MatchLen),
  }
}

async function openHit(file: SearchFileResult, hit: SearchHit) {
  try {
    await tabs.openFile(file.Path)
    // Double rAF: ensure we run after activateTab's scroll-restoration rAF
    requestAnimationFrame(() => requestAnimationFrame(() => {
      tabs.jumpToPosition(hit.Line, hit.Col)
    }))
  } catch (e) {
    toast.error('打开失败: ' + (e as Error).message)
  }
}

function onInputKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter' && flatHits.value.length > 0) {
    e.preventDefault()
    const target = flatHits.value[0]
    openHit(target.file, target.hit)
  } else if (e.key === 'ArrowDown' && flatHits.value.length > 0) {
    e.preventDefault()
    focusedFlatIndex.value = 0
    nextTick(() => focusHit(0))
  } else if (e.key === 'Escape' && query.value) {
    e.preventDefault()
    query.value = ''
    result.value = null
    state.value = 'empty'
    focusedFlatIndex.value = -1
  }
}

function onHitKeydown(e: KeyboardEvent, flatIndex: number) {
  const total = flatHits.value.length
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    const next = Math.min(flatIndex + 1, total - 1)
    focusedFlatIndex.value = next
    focusHit(next)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (flatIndex === 0) {
      // Return to input
      focusedFlatIndex.value = -1
      inputEl.value?.focus()
    } else {
      const prev = flatIndex - 1
      focusedFlatIndex.value = prev
      focusHit(prev)
    }
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const target = flatHits.value[flatIndex]
    if (target) openHit(target.file, target.hit)
  } else if (e.key === 'Home') {
    e.preventDefault()
    focusedFlatIndex.value = 0
    focusHit(0)
  } else if (e.key === 'End') {
    e.preventDefault()
    focusedFlatIndex.value = total - 1
    focusHit(total - 1)
  } else if (e.key === 'Escape') {
    e.preventDefault()
    focusedFlatIndex.value = -1
    inputEl.value?.focus()
  }
}

function focusHit(flatIndex: number) {
  const el = listEl.value?.querySelector<HTMLElement>(`[data-hit-idx="${flatIndex}"]`)
  el?.focus()
  // Scroll into view if needed
  el?.scrollIntoView({ block: 'nearest' })
}

onBeforeUnmount(() => {
  if (debounceTimer) clearTimeout(debounceTimer)
})

// Auto-focus input when panel mounts
nextTick(() => inputEl.value?.focus())
</script>

<template>
  <div class="search-panel">
    <!-- Toolbar -->
    <div class="sp-toolbar">
      <div class="sp-input-wrap">
        <Search :size="13" class="sp-input-icon" />
        <input
          ref="inputEl"
          v-model="query"
          type="text"
          class="sp-input"
          placeholder="搜索工作区"
          aria-label="搜索工作区"
          spellcheck="false"
          @input="scheduleSearch"
          @keydown="onInputKeydown"
        />
      </div>
      <div class="sp-toggles" role="group" aria-label="搜索选项">
        <button
          class="sp-toggle"
          :class="{ active: caseSensitive }"
          :aria-pressed="caseSensitive"
          title="区分大小写"
          @click="caseSensitive = !caseSensitive"
        >
          <CaseSensitive :size="14" />
        </button>
        <button
          class="sp-toggle"
          :class="{ active: regex }"
          :aria-pressed="regex"
          title="正则表达式"
          @click="regex = !regex"
        >
          <Regex :size="14" />
        </button>
        <button
          class="sp-toggle"
          :class="{ active: wholeWord }"
          :aria-pressed="wholeWord"
          title="整词匹配"
          @click="wholeWord = !wholeWord"
        >
          <WholeWord :size="14" />
        </button>
      </div>
    </div>

    <!-- Results / states -->
    <div ref="listEl" class="sp-body">
      <!-- Empty (no query) -->
      <div v-if="state === 'empty' && !query" class="sp-state">
        <p>输入关键词搜索工作区所有文件</p>
        <p class="sp-state-hint">支持大小写、正则、整词切换</p>
      </div>

      <!-- Searching -->
      <div v-else-if="state === 'searching'" class="sp-state">
        <Loader2 :size="14" class="sp-spin" />
        <p>搜索中…</p>
      </div>

      <!-- No results -->
      <div v-else-if="state === 'no-results'" class="sp-state">
        <p>未找到 "{{ query }}" 的匹配</p>
        <p class="sp-state-hint" v-if="!caseSensitive && !regex">试试开启大小写或正则</p>
      </div>

      <!-- Results -->
      <template v-else-if="state === 'results' && result">
        <div v-for="group in fileGroups" :key="group.file.Path" class="sp-file-group">
          <div class="sp-file-header" :title="group.file.RelPath">
            <ChevronRight :size="12" class="sp-file-chevron" />
            <span class="sp-file-path">{{ group.file.RelPath }}</span>
            <span class="sp-file-count">{{ group.file.Hits.length }}</span>
          </div>
          <button
            v-for="item in group.hits"
            :key="`${group.file.Path}:${item.hit.Line}:${item.hit.Col}`"
            class="sp-hit"
            :data-hit-idx="item.flatIndex"
            tabindex="-1"
            @click="openHit(group.file, item.hit)"
            @keydown="onHitKeydown($event, item.flatIndex)"
          >
            <span class="sp-hit-line">{{ item.hit.Line }}</span>
            <span class="sp-hit-text">
              <span class="sp-hit-before">{{ splitHit(item.hit).before }}</span>
              <span class="sp-hit-match">{{ splitHit(item.hit).match }}</span>
              <span class="sp-hit-after">{{ splitHit(item.hit).after }}</span>
            </span>
          </button>
        </div>
      </template>
    </div>

    <!-- Footer summary -->
    <div v-if="state === 'results' && result" class="sp-footer">
      <span>{{ result.Total }} 个结果 · {{ result.Files.length }} 个文件</span>
      <span v-if="result.Truncated" class="sp-truncated">已截断，请细化搜索</span>
    </div>
  </div>
</template>

<style scoped>
.search-panel {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}

/* ===== Toolbar ===== */
.sp-toolbar {
  flex: 0 0 auto;
  padding: var(--space-3) var(--space-4);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  border-bottom: 1px solid var(--border-weak);
}

.sp-input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.sp-input-icon {
  position: absolute;
  left: var(--space-3);
  color: var(--ink-faint);
  pointer-events: none;
}

.sp-input {
  width: 100%;
  padding: 5px var(--space-4) 5px 28px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  color: var(--ink);
  font-size: var(--font-size-ui);
  font-family: var(--font-ui);
  transition: border-color var(--duration-fast) var(--ease-out-quart);
}

.sp-input::placeholder {
  color: var(--ink-faint);
}

.sp-input:focus {
  outline: none;
  border-color: var(--accent);
}

.sp-toggles {
  display: flex;
  gap: var(--space-1);
}

.sp-toggle {
  width: 26px;
  height: 24px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  color: var(--ink-faint);
  transition: background-color var(--duration-fast) var(--ease-out-quart),
              color var(--duration-fast) var(--ease-out-quart);
}

.sp-toggle:hover {
  background: var(--surface-hover);
  color: var(--ink);
}

/* Active: accent as text color, ghost bg (per PRODUCT.md — no decorative fill) */
.sp-toggle.active {
  background: var(--accent-ghost);
  color: var(--accent);
}

.sp-toggle.active:hover {
  color: var(--accent-hover);
}

/* ===== Body / states ===== */
.sp-body {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
}

.sp-state {
  padding: var(--space-8) var(--space-5);
  text-align: center;
  color: var(--ink-faint);
  font-size: var(--font-size-ui);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--space-2);
}

.sp-state-hint {
  font-size: var(--font-size-sm);
  opacity: 0.8;
}

.sp-spin {
  animation: sp-spin 1s linear infinite;
}

@keyframes sp-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .sp-spin { animation: none; }
}

/* ===== Results ===== */
.sp-file-group + .sp-file-group {
  border-top: 1px solid var(--border-weak);
}

.sp-file-header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-2) var(--space-4);
  background: var(--bg-elevated);
  font-size: var(--font-size-sm);
  color: var(--ink-dim);
  position: sticky;
  top: 0;
  z-index: 1;
}

.sp-file-chevron {
  color: var(--ink-faint);
  flex-shrink: 0;
}

.sp-file-path {
  flex: 1;
  min-width: 0;
  font-family: var(--font-mono);
  font-size: var(--font-size-xs);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sp-file-count {
  flex-shrink: 0;
  min-width: 18px;
  height: 16px;
  padding: 0 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--surface-active);
  border-radius: var(--radius-full);
  font-size: var(--font-size-xs);
  color: var(--ink-dim);
  font-family: var(--font-mono);
}

.sp-hit {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  width: 100%;
  padding: 3px var(--space-4) 3px 0;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-out-quart);
}

.sp-hit:hover,
.sp-hit:focus {
  background: var(--surface-hover);
  outline: none;
}

.sp-hit:focus {
  box-shadow: inset 2px 0 0 var(--accent);
}

.sp-hit-line {
  flex-shrink: 0;
  min-width: 32px;
  padding-left: var(--space-4);
  text-align: right;
  font-family: var(--font-mono);
  font-size: var(--font-size-xs);
  color: var(--ink-faint);
  line-height: 1.6;
}

.sp-hit-text {
  flex: 1;
  min-width: 0;
  font-family: var(--font-mono);
  font-size: var(--font-size-xs);
  color: var(--ink-dim);
  white-space: pre;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.6;
}

.sp-hit-before,
.sp-hit-after {
  color: var(--ink-dim);
}

.sp-hit-match {
  background: var(--search-match-bg);
  color: var(--ink);
  border-radius: 1px;
}

/* ===== Footer ===== */
.sp-footer {
  flex: 0 0 auto;
  padding: var(--space-2) var(--space-4);
  border-top: 1px solid var(--border-weak);
  display: flex;
  align-items: center;
  gap: var(--space-3);
  font-size: var(--font-size-xs);
  color: var(--ink-faint);
}

.sp-truncated {
  color: var(--warning);
}
</style>
