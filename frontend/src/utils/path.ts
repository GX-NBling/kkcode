/** Path utility functions (frontend-side, for display purposes) */
export function basename(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return i < 0 ? path : path.slice(i + 1)
}

export function dirname(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return i < 0 ? '' : path.slice(0, i)
}

export function extname(path: string): string {
  const i = path.lastIndexOf('.')
  if (i < 0) return ''
  // Don't treat dot in directory as extension
  const slash = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  if (i < slash) return ''
  return path.slice(i + 1).toLowerCase()
}

/** Get relative path from root, for display */
export function relativePath(root: string, path: string): string {
  if (!root || !path.startsWith(root)) return path
  const rel = path.slice(root.length)
  return rel.startsWith('/') || rel.startsWith('\\') ? rel.slice(1) : rel
}

/** Format file size for display */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** File extension → display color (subtle accent in trees/tabs) */
const EXT_COLORS: Record<string, string> = {
  go: '#00add8',
  js: '#f7df1e',
  mjs: '#f7df1e',
  cjs: '#f7df1e',
  ts: '#3178c6',
  tsx: '#3178c6',
  jsx: '#f7df1e',
  vue: '#42b883',
  py: '#3572a5',
  rs: '#dea584',
  java: '#b07219',
  c: '#555555',
  cpp: '#f34b7d',
  cc: '#f34b7d',
  h: '#555555',
  hpp: '#f34b7d',
  css: '#563d7c',
  scss: '#c6538c',
  html: '#e34c26',
  json: '#292929',
  yml: '#cb171e',
  yaml: '#cb171e',
  md: '#083fa1',
  xml: '#0060ac',
  sh: '#89e051',
  sql: '#e38c00',
}

export function extColor(filename: string): string {
  const ext = extname(filename)
  return EXT_COLORS[ext] || 'var(--ink-faint)'
}
