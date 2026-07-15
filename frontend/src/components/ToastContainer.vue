<script setup lang="ts">
import { useToastStore } from '@/stores/toast'
import { CheckCircle, AlertTriangle, Info, XCircle, X } from 'lucide-vue-next'

const toast = useToastStore()

const icons = {
  info: Info,
  success: CheckCircle,
  warning: AlertTriangle,
  error: XCircle,
}

const colors = {
  info: 'var(--accent)',
  success: 'var(--success)',
  warning: 'var(--warning)',
  error: 'var(--danger)',
}
</script>

<template>
  <TransitionGroup name="toast" tag="div" class="toast-container">
    <div
      v-for="t in toast.items"
      :key="t.id"
      class="toast-item"
      :class="t.type"
      @click="toast.dismiss(t.id)"
    >
      <component
        :is="icons[t.type]"
        :size="16"
        :style="{ color: colors[t.type] }"
        class="toast-icon"
      />
      <span class="toast-msg">{{ t.message }}</span>
      <X :size="14" class="toast-close" />
    </div>
  </TransitionGroup>
</template>

<style scoped>
.toast-container {
  position: fixed;
  right: var(--space-6);
  bottom: calc(var(--statusbar-h) + var(--space-5));
  z-index: var(--z-toast);
  display: flex;
  flex-direction: column-reverse;
  gap: var(--space-3);
  pointer-events: none;
}

.toast-item {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-4) var(--space-5);
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-lg);
  max-width: 360px;
  cursor: pointer;
  pointer-events: auto;
  font-size: var(--font-size-ui);
  color: var(--ink);
}

.toast-item.error {
  border-color: var(--danger-weak);
}

.toast-icon {
  flex-shrink: 0;
}

.toast-msg {
  flex: 1;
  line-height: 1.4;
}

.toast-close {
  color: var(--ink-faint);
  flex-shrink: 0;
}

/* Transition */
.toast-enter-active {
  transition: all var(--duration-normal) var(--ease-out-quart);
}
.toast-leave-active {
  transition: all var(--duration-fast) var(--ease-out-quart);
  position: absolute;
  right: var(--space-6);
}
.toast-enter-from {
  opacity: 0;
  transform: translateX(20px);
}
.toast-leave-to {
  opacity: 0;
  transform: translateX(20px);
}
.toast-move {
  transition: transform var(--duration-normal) var(--ease-out-quart);
}
</style>
