/** Toast notification store */
import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface ToastItem {
  id: number
  message: string
  type: 'info' | 'error' | 'success' | 'warning'
  timeout: number
}

let counter = 0

export const useToastStore = defineStore('toast', () => {
  const items = ref<ToastItem[]>([])

  function show(message: string, type: ToastItem['type'] = 'info', timeout = 3000) {
    const id = ++counter
    items.value.push({ id, message, type, timeout })
    if (timeout > 0) {
      setTimeout(() => dismiss(id), timeout)
    }
    // Cap to 5 toasts
    if (items.value.length > 5) {
      items.value.shift()
    }
  }

  function info(msg: string) { show(msg, 'info') }
  function error(msg: string) { show(msg, 'error', 5000) }
  function success(msg: string) { show(msg, 'success') }
  function warning(msg: string) { show(msg, 'warning', 4000) }

  function dismiss(id: number) {
    const idx = items.value.findIndex(t => t.id === id)
    if (idx >= 0) items.value.splice(idx, 1)
  }

  return { items, show, info, error, success, warning, dismiss }
})
