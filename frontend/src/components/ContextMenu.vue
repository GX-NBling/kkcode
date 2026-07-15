<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue'
import type { ContextMenuItem } from '@/types'

const props = defineProps<{
  items: ContextMenuItem[]
  x: number
  y: number
}>()

const emit = defineEmits<{ close: [] }>()

const menuEl = ref<HTMLElement | null>(null)
const actualX = ref(props.x)
const actualY = ref(props.y)
const focusedIndex = ref(0)

// Indices of items that can be focused (not separator, not disabled)
const selectableIndices = computed(() => {
  const arr: number[] = []
  props.items.forEach((it, i) => {
    if (!it.separator && !it.disabled) arr.push(i)
  })
  return arr
})

function clampFocused() {
  const sel = selectableIndices.value
  if (sel.length === 0) {
    focusedIndex.value = -1
    return
  }
  if (!sel.includes(focusedIndex.value)) {
    focusedIndex.value = sel[0]
  }
}

function onDocClick(e: MouseEvent) {
  if (menuEl.value && !menuEl.value.contains(e.target as Node)) {
    emit('close')
  }
}

function onKeydown(e: KeyboardEvent) {
  const sel = selectableIndices.value
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
    return
  }
  if (sel.length === 0) return
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    const cur = sel.indexOf(focusedIndex.value)
    focusedIndex.value = sel[(cur + 1) % sel.length]
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    const cur = sel.indexOf(focusedIndex.value)
    focusedIndex.value = sel[(cur - 1 + sel.length) % sel.length]
  } else if (e.key === 'Enter') {
    e.preventDefault()
    const item = props.items[focusedIndex.value]
    if (item && !item.separator && !item.disabled) {
      emit('close')
      nextTick(() => item.action())
    }
  } else if (e.key === 'Home') {
    e.preventDefault()
    focusedIndex.value = sel[0]
  } else if (e.key === 'End') {
    e.preventDefault()
    focusedIndex.value = sel[sel.length - 1]
  }
}

function handleClick(item: ContextMenuItem) {
  if (item.disabled || item.separator) return
  emit('close')
  nextTick(() => item.action())
}

onMounted(async () => {
  document.addEventListener('mousedown', onDocClick, true)
  document.addEventListener('keydown', onKeydown, true)
  clampFocused()
  await nextTick()
  if (menuEl.value) {
    menuEl.value.focus()
    const rect = menuEl.value.getBoundingClientRect()
    if (actualX.value + rect.width > window.innerWidth) {
      actualX.value = Math.max(8, window.innerWidth - rect.width - 8)
    }
    if (actualY.value + rect.height > window.innerHeight) {
      actualY.value = Math.max(8, window.innerHeight - rect.height - 8)
    }
  }
})

onUnmounted(() => {
  document.removeEventListener('mousedown', onDocClick, true)
  document.removeEventListener('keydown', onKeydown, true)
})
</script>

<template>
  <div
    ref="menuEl"
    class="context-menu"
    role="menu"
    tabindex="-1"
    :style="{ left: actualX + 'px', top: actualY + 'px' }"
  >
    <template v-for="(item, i) in items" :key="i">
      <div v-if="item.separator" class="cm-separator" role="separator" />
      <button
        v-else
        class="cm-item"
        :class="{ danger: item.danger, disabled: item.disabled, focused: i === focusedIndex }"
        :disabled="item.disabled"
        role="menuitem"
        :aria-disabled="item.disabled"
        @click="handleClick(item)"
        @mousemove="focusedIndex = i"
      >
        <span class="cm-label">{{ item.label }}</span>
        <span v-if="item.shortcut" class="cm-shortcut">{{ item.shortcut }}</span>
      </button>
    </template>
  </div>
</template>

<style scoped>
.context-menu {
  position: fixed;
  z-index: var(--z-context-menu);
  min-width: 180px;
  padding: var(--space-2);
  background: var(--surface-2);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-xl);
  animation: scaleIn var(--duration-fast) var(--ease-out-quart);
  transform-origin: top left;
  outline: none;
}

@keyframes scaleIn {
  from { opacity: 0; transform: scale(0.96); }
  to { opacity: 1; transform: scale(1); }
}

.cm-separator {
  height: 1px;
  background: var(--border);
  margin: var(--space-2) 0;
}

.cm-item {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-6);
  padding: var(--space-2) var(--space-4);
  border-radius: var(--radius-sm);
  font-size: var(--font-size-ui);
  color: var(--ink);
  text-align: left;
  transition: background-color var(--duration-fast) var(--ease-out-quart);
}

.cm-item.focused:not(.disabled),
.cm-item:hover:not(.disabled) {
  background: var(--surface-hover);
}

.cm-item.danger {
  color: var(--danger);
}

.cm-item.danger.focused,
.cm-item.danger:hover {
  background: var(--danger-weak);
}

.cm-item.disabled {
  opacity: 0.4;
  cursor: default;
}

.cm-shortcut {
  font-size: var(--font-size-xs);
  color: var(--ink-faint);
  font-family: var(--font-mono);
}
</style>
