/** Maps file extensions to CodeMirror 6 language support packages */
import { javascript } from '@codemirror/lang-javascript'
import { python } from '@codemirror/lang-python'
import { css } from '@codemirror/lang-css'
import { html } from '@codemirror/lang-html'
import { json } from '@codemirror/lang-json'
import { markdown } from '@codemirror/lang-markdown'
import { rust } from '@codemirror/lang-rust'
import { java } from '@codemirror/lang-java'
import { cpp } from '@codemirror/lang-cpp'
import { yaml } from '@codemirror/lang-yaml'
import type { Extension } from '@codemirror/state'

interface LangDef {
  name: string
  extensions: string[]
  load: () => Extension
}

const LANGS: LangDef[] = [
  { name: 'JavaScript', extensions: ['js', 'mjs', 'cjs'], load: () => javascript() },
  { name: 'TypeScript', extensions: ['ts', 'mts', 'cts'], load: () => javascript({ typescript: true }) },
  { name: 'JSX', extensions: ['jsx'], load: () => javascript({ jsx: true }) },
  { name: 'TSX', extensions: ['tsx'], load: () => javascript({ jsx: true, typescript: true }) },
  { name: 'Python', extensions: ['py', 'pyw', 'pyi'], load: () => python() },
  { name: 'CSS', extensions: ['css'], load: () => css() },
  { name: 'SCSS', extensions: ['scss', 'sass'], load: () => css() },
  { name: 'HTML', extensions: ['html', 'htm', 'xhtml'], load: () => html() },
  { name: 'JSON', extensions: ['json', 'jsonc', 'json5'], load: () => json() },
  { name: 'Markdown', extensions: ['md', 'markdown', 'mdx'], load: () => markdown() },
  { name: 'Rust', extensions: ['rs'], load: () => rust() },
  { name: 'Java', extensions: ['java'], load: () => java() },
  { name: 'C', extensions: ['c', 'h'], load: () => cpp() },
  { name: 'C++', extensions: ['cpp', 'cc', 'cxx', 'hpp', 'hxx'], load: () => cpp() },
  { name: 'YAML', extensions: ['yml', 'yaml'], load: () => yaml() },
  { name: 'XML', extensions: ['xml', 'svg', 'rss', 'atom'], load: () => html() },
  { name: 'Vue', extensions: ['vue'], load: () => html() },
  { name: 'Go', extensions: ['go'], load: () => javascript() },
]

const EXT_MAP = new Map<string, LangDef>()
for (const lang of LANGS) {
  for (const ext of lang.extensions) {
    EXT_MAP.set(ext, lang)
  }
}

export function langFromPath(path: string): LangDef | null {
  const dot = path.lastIndexOf('.')
  if (dot < 0) return null
  const ext = path.slice(dot + 1).toLowerCase()
  return EXT_MAP.get(ext) || null
}

export function langNameFromPath(path: string): string {
  return langFromPath(path)?.name || 'Plain Text'
}

export function getLanguageExtension(path: string): Extension | null {
  const def = langFromPath(path)
  if (!def) return null
  return def.load()
}

export function getAllExtensions(): string[] {
  return Array.from(EXT_MAP.keys())
}
