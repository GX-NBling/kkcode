/** Shared application types */

export interface Tab {
  id: string
  path: string
  name: string
  dirty: boolean
  lineEnd: '\n' | '\r\n'
  noTrailing: boolean
  modTime: number
  readOnly: boolean
  scrollTop: number
  cursorPos: { line: number; col: number }
  hasExternalChange: boolean
}

export type ThemeMode = 'dark' | 'light' | 'system'

export interface Settings {
  theme: ThemeMode
  fontSize: number
  tabSize: number
  wordWrap: boolean
  showMinimap: boolean
  showLineNumbers: boolean
  highlightActiveLine: boolean
  bracketPairColorization: boolean
}

export interface Command {
  id: string
  label: string
  shortcut?: string
  category: string
  action: () => void | Promise<void>
}

export interface ContextMenuItem {
  label: string
  shortcut?: string
  action: () => void
  danger?: boolean
  separator?: boolean
  disabled?: boolean
}

export type SidebarPanel = 'files' | 'search'

export interface TreeNode {
  name: string
  path: string
  isDir: boolean
  loaded: boolean
  expanded: boolean
  loading: boolean
  children: TreeNode[]
  parent: TreeNode | null
}
