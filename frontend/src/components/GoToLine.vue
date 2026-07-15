<script setup lang="ts">
/**
 * GoToLine — lightweight top-center input for jumping to a line (and optional
 * column) in the active document.
 *
 * Accepts:
 *  - "42"     → line 42, col 1
 *  - "42:7"   → line 42, col 7
 *  - "42,7"   → same (comma tolerated)
 *
 * Enter jumps and closes; Esc closes without moving. Tab does nothing (single
 * field). Focus is trapped and returned to the opener on close.
 */
import { ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { useTabsStore } from '@/stores/tabs'

const emit = defineEmits<{ close: [] }>()

const tabs = useTabsStore()

const inputEl = ref<HTMLInputElement | null>(null)
const value = ref('')
const error = ref('')
let lastFocused: HTMLElement | null = null

const currentLine = computed(() => tabs.activeTab?.cursorPos.line ?? 0)
const currentCol = computed(() => tabs.activeTab?.cursorPos.col ?? 0)

function parse(s: string): { line: number; col: number } | null {
  const trimmed = s.trim()
  if (!trimmed) return null
  const parts = trimmed.split(/[:,]/)
  const ln = parseInt(parts[0], 10)
  if (!Number.isFinite(ln) || ln < 1) return null
  let col = 1
  if (parts.length > 1) {
    const c = parseInt(parts[1], 10)
    if (!Number.isFinite(c) || c < 1) return null
    col = c
  }
  return { line: ln, col }
}

function submit() {
  const parsed = parse(value.value)
  if (!parsed) {
    error.value = '格式无效，请输入 行号 或 行号:列号'
    return
  }
  tabs.jumpToPosition(parsed.line, parsed.col)
  emit('close')
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
    return
  }
  if (e.key === 'Enter') {
    e.preventDefault()
    submit()
    return
  }
  // Single-field: trap Tab so focus doesn't escape
  if (e.key === 'Tab') {
    e.preventDefault()
  }
}

function onBackdrop(e: MouseEvent) {
  if (e.target === e.currentTarget) emit('close')
}

onMounted(() => {
  lastFocused = document.activeElement as HTMLElement
  nextTick(() => inputEl.value?.focus())
})

onBeforeUnmount(() => {
  lastFocused?.focus?.()
})
</script>

<template>
  <Transition name="gl-fade">
    <div class="gl-backdrop" @mousedown="onBackdrop" @keydown="onKeydown" tabindex="-1">
      <div
        class="gl-modal"
        role="dialog"
        aria-modal="true"
        aria-label="跳转到行"
        tabindex="-1"
        @mousedown.stop
      >
        <div class="gl-input-wrap">
          <span class="gl-label">行</span>
          <input
            ref="inputEl"
            v-model="value"
            type="text"
            class="gl-input"
            :placeholder="`当前 ${currentLine}:${currentCol}  ·  输入 行号 或 行号:列号`"
            aria-label="行号"
            spellcheck="false"
            @input="error = ''"
          />
        </div>
        <span v-if="error" class="gl-error">{{ error }}</span>
        <span v-else class="gl-hint">Enter 跳转 · Esc 取消</span>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.gl-backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--z-command-palette);
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding-top: 12vh;
  outline: none;
}

.gl-modal {
  width: 380px;
  max-width: calc(100vw - 64px);
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-xl);
  padding: var(--space-4) var(--space-5);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  animation: glIn var(--duration-normal) var(--ease-out-quart);
  transform-origin: top center;
}

@keyframes glIn {
  from { opacity: 0; transform: translateY(-8px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.gl-input-wrap {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 0 var(--space-3);
  transition: border-color var(--duration-fast) var(--ease-out-quart);
}

.gl-input-wrap:focus-within {
  border-color: var(--accent);
}

.gl-label {
  color: var(--ink-faint);
  font-size: var(--font-size-sm);
  font-family: var(--font-mono);
  flex-shrink: 0;
}

.gl-input {
  flex: 1;
  min-width: 0;
  padding: 7px 0;
  color: var(--ink);
  font-size: var(--font-size-ui);
  font-family: var(--font-mono);
  background: transparent;
  border: none;
  outline: none;
}

.gl-input::placeholder {
  color: var(--ink-faint);
  font-family: var(--font-ui);
}

.gl-hint {
  font-size: var(--font-size-xs);
  color: var(--ink-faint);
  padding-left: var(--space-1);
}

.gl-error {
  font-size: var(--font-size-xs);
  color: var(--danger);
  padding-left: var(--space-1);
}

.gl-fade-enter-active, .gl-fade-leave-active {
  transition: opacity var(--duration-fast) var(--ease-out-quart);
}
.gl-fade-enter-from, .gl-fade-leave-to {
  opacity: 0;
}
</style>
