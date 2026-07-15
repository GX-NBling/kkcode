/**
 * Command palette store — registry of commands + palette open/close state.
 */
import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { Command } from '@/types'

export const usePaletteStore = defineStore('palette', () => {
  const open = ref(false)
  const mode = ref<'file' | 'command'>('command')
  const query = ref('')
  const commands = ref<Command[]>([])

  function register(cmd: Command) {
    if (!commands.value.some(c => c.id === cmd.id)) {
      commands.value.push(cmd)
    }
  }

  function unregister(id: string) {
    commands.value = commands.value.filter(c => c.id !== id)
  }

  function openPalette(m: 'file' | 'command' = 'command') {
    mode.value = m
    query.value = ''
    open.value = true
  }

  function closePalette() {
    open.value = false
    query.value = ''
  }

  function togglePalette() {
    if (open.value) closePalette()
    else openPalette('command')
  }

  return { open, mode, query, commands, register, unregister, openPalette, closePalette, togglePalette }
})
