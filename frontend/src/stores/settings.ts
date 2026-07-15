/**
 * Settings store — theme, font, editor preferences.
 * Persisted to localStorage. Applies theme to <html data-theme>.
 */
import { defineStore } from 'pinia'
import { ref, watch, onMounted } from 'vue'
import type { Settings, ThemeMode } from '@/types'

const STORAGE_KEY = 'kkcode:settings'

const defaults: Settings = {
  theme: 'dark',
  fontSize: 13.5,
  tabSize: 2,
  wordWrap: false,
  showMinimap: true,
  showLineNumbers: true,
  highlightActiveLine: true,
  bracketPairColorization: true,
}

function load(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return defaults
    return { ...defaults, ...JSON.parse(raw) }
  } catch {
    return defaults
  }
}

function detectSystemTheme(): 'dark' | 'light' {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export const useSettingsStore = defineStore('settings', () => {
  const settings = ref<Settings>(load())
  const resolvedTheme = ref<'dark' | 'light'>('dark')

  function applyTheme() {
    const actual = settings.value.theme === 'system' ? detectSystemTheme() : settings.value.theme
    resolvedTheme.value = actual
    document.documentElement.dataset.theme = actual
  }

  function setTheme(mode: ThemeMode) {
    settings.value.theme = mode
  }

  function setFontSize(size: number) {
    settings.value.fontSize = Math.max(8, Math.min(32, size))
  }

  function setTabSize(size: number) {
    settings.value.tabSize = Math.max(1, Math.min(8, size))
  }

  function toggle<K extends keyof Settings>(key: K) {
    settings.value[key] = !settings.value[key] as any
  }

  function update<K extends keyof Settings>(key: K, value: Settings[K]) {
    settings.value[key] = value
  }

  // Persist to localStorage
  watch(settings, (val) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(val))
  }, { deep: true })

  // Apply theme whenever it changes
  watch(() => settings.value.theme, applyTheme, { immediate: true })

  // Listen to system theme changes if in system mode
  onMounted(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', () => {
      if (settings.value.theme === 'system') applyTheme()
    })
  })

  return {
    settings,
    resolvedTheme,
    setTheme,
    setFontSize,
    setTabSize,
    toggle,
    update,
    applyTheme,
  }
})
