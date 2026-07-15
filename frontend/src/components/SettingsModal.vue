<script setup lang="ts">
/**
 * SettingsModal — centered modal with appearance + editor sections.
 * Changes apply immediately and persist to localStorage via the settings store.
 * No minimap toggle (v1 doesn't implement minimap rendering).
 */
import { ref, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { X, Sun, Moon, Monitor, Minus, Plus } from 'lucide-vue-next'
import { useSettingsStore } from '@/stores/settings'
import type { ThemeMode } from '@/types'

const emit = defineEmits<{ close: [] }>()

const settings = useSettingsStore()

const modalEl = ref<HTMLElement | null>(null)
let lastFocused: HTMLElement | null = null

const themes: { mode: ThemeMode; label: string; icon: typeof Sun }[] = [
  { mode: 'dark', label: '暗色', icon: Moon },
  { mode: 'light', label: '亮色', icon: Sun },
  { mode: 'system', label: '跟随系统', icon: Monitor },
]

const tabSizes = [2, 4, 6, 8]

type BooleanKey = 'wordWrap' | 'showLineNumbers' | 'highlightActiveLine' | 'bracketPairColorization'

const toggleRows: { key: BooleanKey; name: string; desc: string }[] = [
  { key: 'wordWrap', name: '自动换行', desc: '长行折叠显示（不插入真实换行）' },
  { key: 'showLineNumbers', name: '行号', desc: '在左侧显示行号' },
  { key: 'highlightActiveLine', name: '当前行高亮', desc: '高亮光标所在行' },
  { key: 'bracketPairColorization', name: '括号配对', desc: '匹配括号高亮' },
]

function isOn(key: BooleanKey): boolean {
  return settings.settings[key] as boolean
}

function flip(key: BooleanKey) {
  settings.toggle(key)
}

function onBackdrop(e: MouseEvent) {
  // Only close when the backdrop itself (not modal children) is clicked
  if (e.target === e.currentTarget) emit('close')
}

function focusableEls(): HTMLElement[] {
  if (!modalEl.value) return []
  const sel = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
  return Array.from(modalEl.value.querySelectorAll<HTMLElement>(sel))
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    emit('close')
    return
  }
  if (e.key !== 'Tab') return
  const els = focusableEls()
  if (els.length === 0) return
  const first = els[0]
  const last = els[els.length - 1]
  const active = document.activeElement as HTMLElement
  if (e.shiftKey) {
    if (active === first || !modalEl.value?.contains(active)) {
      e.preventDefault()
      last.focus()
    }
  } else {
    if (active === last) {
      e.preventDefault()
      first.focus()
    }
  }
}

onMounted(() => {
  lastFocused = document.activeElement as HTMLElement
  nextTick(() => {
    const els = focusableEls()
    if (els.length > 0) els[0].focus()
    else modalEl.value?.focus()
  })
})

onBeforeUnmount(() => {
  // Return focus to the element that opened the modal
  lastFocused?.focus?.()
})
</script>

<template>
  <Transition name="sm-fade">
    <div class="sm-backdrop" @mousedown="onBackdrop" @keydown="onKeydown" tabindex="-1">
      <div
        class="sm-modal"
        ref="modalEl"
        role="dialog"
        aria-modal="true"
        aria-label="设置"
        tabindex="-1"
        @mousedown.stop
      >
        <header class="sm-header">
          <h2>设置</h2>
          <button class="sm-close" title="关闭 (Esc)" @click="emit('close')">
            <X :size="18" />
          </button>
        </header>

        <div class="sm-body">
          <!-- ===== Appearance ===== -->
          <section class="sm-section">
            <h3 class="sm-section-title">外观</h3>

            <div class="sm-row">
              <div class="sm-row-label">
                <span class="sm-row-name">主题</span>
                <span class="sm-row-desc">切换暗色 / 亮色 / 跟随系统</span>
              </div>
              <div class="sm-segment">
                <button
                  v-for="t in themes"
                  :key="t.mode"
                  class="sm-seg-btn"
                  :class="{ active: settings.settings.theme === t.mode }"
                  @click="settings.setTheme(t.mode)"
                >
                  <component :is="t.icon" :size="14" />
                  {{ t.label }}
                </button>
              </div>
            </div>

            <div class="sm-row">
              <div class="sm-row-label">
                <span class="sm-row-name">字体大小</span>
                <span class="sm-row-desc">编辑器与等宽字体的字号</span>
              </div>
              <div class="sm-stepper">
                <button class="sm-step-btn" :disabled="settings.settings.fontSize <= 8" @click="settings.setFontSize(settings.settings.fontSize - 0.5)">
                  <Minus :size="14" />
                </button>
                <span class="sm-step-value">{{ settings.settings.fontSize.toFixed(1) }}px</span>
                <button class="sm-step-btn" :disabled="settings.settings.fontSize >= 32" @click="settings.setFontSize(settings.settings.fontSize + 0.5)">
                  <Plus :size="14" />
                </button>
              </div>
            </div>
          </section>

          <!-- ===== Editor ===== -->
          <section class="sm-section">
            <h3 class="sm-section-title">编辑器</h3>

            <div class="sm-row">
              <div class="sm-row-label">
                <span class="sm-row-name">Tab 宽度</span>
                <span class="sm-row-desc">缩进占用的空格数</span>
              </div>
              <div class="sm-segment">
                <button
                  v-for="n in tabSizes"
                  :key="n"
                  class="sm-seg-btn sm-seg-sm"
                  :class="{ active: settings.settings.tabSize === n }"
                  @click="settings.setTabSize(n)"
                >
                  {{ n }}
                </button>
              </div>
            </div>

            <div class="sm-row sm-toggle-row" v-for="t in toggleRows" :key="t.key">
              <div class="sm-row-label">
                <span class="sm-row-name">{{ t.name }}</span>
                <span class="sm-row-desc">{{ t.desc }}</span>
              </div>
              <button
                class="sm-switch"
                :class="{ on: isOn(t.key) }"
                :aria-pressed="isOn(t.key)"
                @click="flip(t.key)"
              >
                <span class="sm-switch-knob" />
              </button>
            </div>
          </section>
        </div>

        <footer class="sm-footer">
          <span class="sm-hint">更改自动保存</span>
        </footer>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.sm-backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--z-modal-backdrop);
  background: var(--overlay);
  display: flex;
  align-items: center;
  justify-content: center;
  outline: none;
}

.sm-modal {
  width: 560px;
  max-width: calc(100vw - 64px);
  max-height: calc(100vh - 96px);
  display: flex;
  flex-direction: column;
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-xl);
  overflow: hidden;
  animation: smIn var(--duration-normal) var(--ease-out-quart);
  transform-origin: center;
}

@keyframes smIn {
  from { opacity: 0; transform: scale(0.96); }
  to { opacity: 1; transform: scale(1); }
}

.sm-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--space-5) var(--space-6);
  border-bottom: 1px solid var(--border-weak);
}

.sm-header h2 {
  font-size: 15px;
  font-weight: 600;
  color: var(--ink);
  letter-spacing: -0.01em;
}

.sm-close {
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  color: var(--ink-faint);
  transition: background-color var(--duration-fast) var(--ease-out-quart),
              color var(--duration-fast) var(--ease-out-quart);
}
.sm-close:hover {
  background: var(--surface-hover);
  color: var(--ink);
}

.sm-body {
  flex: 1;
  overflow-y: auto;
  padding: var(--space-5) var(--space-6);
}

.sm-section + .sm-section {
  margin-top: var(--space-7);
  padding-top: var(--space-6);
  border-top: 1px solid var(--border-weak);
}

.sm-section-title {
  font-size: var(--font-size-sm);
  font-weight: 600;
  color: var(--ink-dim);
  margin-bottom: var(--space-3);
}

.sm-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-6);
  padding: var(--space-4) 0;
}

.sm-row + .sm-row {
  border-top: 1px solid var(--border-weak);
}

.sm-toggle-row {
  cursor: default;
}

.sm-row-label {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.sm-row-name {
  font-size: var(--font-size-ui);
  color: var(--ink);
}

.sm-row-desc {
  font-size: var(--font-size-xs);
  color: var(--ink-faint);
}

/* Segmented control */
.sm-segment {
  display: inline-flex;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 2px;
  gap: 2px;
}

.sm-seg-btn {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  padding: 5px 10px;
  border-radius: var(--radius-sm);
  font-size: var(--font-size-sm);
  color: var(--ink-dim);
  transition: background-color var(--duration-fast) var(--ease-out-quart),
              color var(--duration-fast) var(--ease-out-quart);
}

.sm-seg-btn:hover:not(.active) {
  color: var(--ink);
}

.sm-seg-btn.active {
  background: var(--surface-active);
  color: var(--ink);
  box-shadow: var(--shadow-sm);
}

.sm-seg-sm {
  min-width: 32px;
  justify-content: center;
  padding: 5px 8px;
  font-family: var(--font-mono);
}

/* Stepper (font size) */
.sm-stepper {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 2px;
}

.sm-step-btn {
  width: 26px;
  height: 26px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--radius-sm);
  color: var(--ink-dim);
  transition: background-color var(--duration-fast) var(--ease-out-quart),
              color var(--duration-fast) var(--ease-out-quart);
}
.sm-step-btn:hover:not(:disabled) {
  background: var(--surface-active);
  color: var(--ink);
}
.sm-step-btn:disabled {
  opacity: 0.35;
  cursor: default;
}

.sm-step-value {
  min-width: 56px;
  text-align: center;
  font-family: var(--font-mono);
  font-size: var(--font-size-sm);
  color: var(--ink);
}

/* Switch */
.sm-switch {
  width: 36px;
  height: 20px;
  flex: 0 0 auto;
  background: var(--surface-active);
  border-radius: var(--radius-full);
  position: relative;
  transition: background-color var(--duration-normal) var(--ease-out-quart);
}

.sm-switch-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 16px;
  height: 16px;
  background: var(--ink);
  border-radius: var(--radius-full);
  transition: transform var(--duration-normal) var(--ease-out-quart);
}

.sm-switch.on {
  background: var(--accent);
}

.sm-switch.on .sm-switch-knob {
  transform: translateX(16px);
  background: #fff;
}

.sm-footer {
  padding: var(--space-3) var(--space-6);
  border-top: 1px solid var(--border-weak);
  text-align: right;
}

.sm-hint {
  font-size: var(--font-size-xs);
  color: var(--ink-faint);
}

.sm-fade-enter-active, .sm-fade-leave-active {
  transition: opacity var(--duration-fast) var(--ease-out-quart);
}
.sm-fade-enter-from, .sm-fade-leave-to {
  opacity: 0;
}
</style>
