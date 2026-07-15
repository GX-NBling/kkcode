<script setup lang="ts">
/**
 * FileTree — workspace file explorer with full keyboard nav + context menu.
 *
 * Keyboard (when tree is focused):
 *  - ArrowUp/Down: move focus
 *  - ArrowRight: expand dir / enter first child
 *  - ArrowLeft: collapse dir / jump to parent
 *  - Home/End: first/last
 *  - Enter/Space: toggle / open
 *  - ContextMenu key (or right-click): open context menu
 *
 * Context menu actions (dirs): new file, new folder, rename, delete,
 *   copy path, copy relative path.
 * Context menu actions (files): rename, delete, copy path, copy relative path.
 *
 * After create/rename/delete, the affected directory's children are reloaded
 * and the tabs store is notified so open tabs stay in sync.
 */
import { ref, computed, onMounted, watch, nextTick } from 'vue'
import { ChevronRight, ChevronDown, FileText, Folder, FolderOpen, Loader2 } from 'lucide-vue-next'
import { api } from '@/services/api'
import { useWorkspaceStore } from '@/stores/workspace'
import { useTabsStore } from '@/stores/tabs'
import { useToastStore } from '@/stores/toast'
import { extColor, dirname } from '@/utils/path'
import ContextMenu from '@/components/ContextMenu.vue'
import type { ContextMenuItem } from '@/types'

interface TreeNode {
  name: string
  path: string
  isDir: boolean
  loaded: boolean
  expanded: boolean
  loading: boolean
  children: TreeNode[]
}

interface VisibleRow {
  node: TreeNode
  depth: number
}

const workspace = useWorkspaceStore()
const tabs = useTabsStore()
const toast = useToastStore()

const rootNodes = ref<TreeNode[]>([])
const treeEl = ref<HTMLElement | null>(null)
const focusedIndex = ref(0)

// Bumped after every tree mutation (load/toggle/reload). visibleRows depends
// on it, so any structural change forces a recompute even if Vue's deep
// reactivity misses the nested mutation in an async callback.
const treeVersion = ref(0)
function bumpTree() { treeVersion.value++ }

// Context menu state
const menuOpen = ref(false)
const menuX = ref(0)
const menuY = ref(0)
const menuItems = ref<ContextMenuItem[]>([])

const visibleRows = computed<VisibleRow[]>(() => {
  // Read treeVersion to create a dependency on manual bump signals.
  void treeVersion.value
  const result: VisibleRow[] = []
  function flatten(nodes: TreeNode[], depth: number) {
    for (const node of nodes) {
      result.push({ node, depth })
      if (node.isDir && node.expanded && node.children.length > 0) {
        flatten(node.children, depth + 1)
      }
    }
  }
  flatten(rootNodes.value, 0)
  return result
})

watch(visibleRows, (rows) => {
  if (focusedIndex.value >= rows.length) {
    focusedIndex.value = Math.max(0, rows.length - 1)
  }
})

async function loadChildren(node: TreeNode): Promise<void> {
  if (node.loaded || node.loading) return
  node.loading = true
  bumpTree()
  try {
    const children = await api.getChildren(node.path)
    node.children = children.map(c => ({
      name: c.Name,
      path: c.Path,
      isDir: c.IsDir,
      loaded: false,
      expanded: false,
      loading: false,
      children: [],
    }))
    node.loaded = true
  } catch (err) {
    toast.error(`加载目录失败: ${(err as Error).message}`)
  } finally {
    node.loading = false
    bumpTree()
  }
}

/** Force-reload a directory's children (preserves nothing — caller decides). */
async function reloadChildren(node: TreeNode): Promise<void> {
  node.loaded = false
  node.loading = false
  node.children = []
  await loadChildren(node)
}

async function toggleNode(node: TreeNode) {
  if (!node.isDir) {
    await openFile(node)
    return
  }
  if (!node.loaded) {
    await loadChildren(node)
  }
  node.expanded = !node.expanded
  bumpTree()
}

async function openFile(node: TreeNode) {
  try {
    await tabs.openFile(node.path)
  } catch (err) {
    toast.error(`打开失败: ${(err as Error).message}`)
  }
}

async function loadRoot() {
  if (!workspace.root) return
  const root: TreeNode = {
    name: workspace.rootName,
    path: workspace.root,
    isDir: true,
    loaded: false,
    expanded: false,
    loading: false,
    children: [],
  }
  rootNodes.value = [root]
  // CRITICAL: operate on the reactive proxy, not the local `root` variable.
  // `rootNodes.value = [root]` creates a proxy, but `root` still points at the
  // raw object. Mutating the raw object bypasses the proxy's setter and does
  // not trigger reactivity — the tree would appear stuck until a forced re-render.
  const rootProxy = rootNodes.value[0]
  await loadChildren(rootProxy)
  rootProxy.expanded = true
  bumpTree()
  focusedIndex.value = 0
}

function fileColor(name: string): string {
  return extColor(name)
}

function setFocus(i: number) {
  focusedIndex.value = i
  nextTick(scrollFocusedIntoView)
}

function scrollFocusedIntoView() {
  const el = treeEl.value?.querySelector<HTMLElement>(`.tree-row[data-idx="${focusedIndex.value}"]`)
  el?.scrollIntoView({ block: 'nearest' })
}

function onTreeKeydown(e: KeyboardEvent) {
  const rows = visibleRows.value
  if (rows.length === 0) return
  const i = focusedIndex.value
  const row = rows[i]
  if (!row) return

  switch (e.key) {
    case 'ArrowDown':
      e.preventDefault()
      setFocus(Math.min(i + 1, rows.length - 1))
      break
    case 'ArrowUp':
      e.preventDefault()
      setFocus(Math.max(i - 1, 0))
      break
    case 'Home':
      e.preventDefault()
      setFocus(0)
      break
    case 'End':
      e.preventDefault()
      setFocus(rows.length - 1)
      break
    case 'ArrowRight': {
      e.preventDefault()
      if (row.node.isDir) {
        if (!row.node.expanded) {
          toggleNode(row.node)
        } else if (i + 1 < rows.length && rows[i + 1].depth > row.depth) {
          setFocus(i + 1)
        }
      }
      break
    }
    case 'ArrowLeft': {
      e.preventDefault()
      if (row.node.isDir && row.node.expanded) {
        row.node.expanded = false
      } else if (row.depth > 0) {
        for (let j = i - 1; j >= 0; j--) {
          if (rows[j].depth < row.depth) {
            setFocus(j)
            break
          }
        }
      }
      break
    }
    case 'Enter':
    case ' ':
      e.preventDefault()
      toggleNode(row.node)
      break
    case 'ContextMenu': {
      e.preventDefault()
      // KeyboardEvent has no clientX/clientY; position menu at the focused row.
      const rowEl = treeEl.value?.querySelector<HTMLElement>(`.tree-row[data-idx="${i}"]`)
      const rect = rowEl?.getBoundingClientRect()
      openContextMenu(row.node, {
        clientX: rect ? rect.left + 8 : 100,
        clientY: rect ? rect.bottom : 100,
      })
      break
    }
  }
}

function onRowClick(i: number, node: TreeNode) {
  focusedIndex.value = i
  toggleNode(node)
}

function onRowContextMenu(e: MouseEvent, node: TreeNode) {
  e.preventDefault()
  openContextMenu(node, e)
}

// ===== Context menu =====

function openContextMenu(node: TreeNode, e: { clientX: number; clientY: number }) {
  const items: ContextMenuItem[] = []
  const sep = () => ({ label: '', separator: true, action: () => {} })

  if (node.isDir) {
    items.push({ label: '新建文件', action: () => onNewFile(node) })
    items.push({ label: '新建文件夹', action: () => onNewDirectory(node) })
    items.push(sep())
  }
  items.push({ label: '重命名', action: () => onRename(node) })
  items.push({ label: '删除', danger: true, action: () => onDelete(node) })
  items.push(sep())
  items.push({ label: '复制路径', action: () => onCopyPath(node) })
  items.push({ label: '复制相对路径', action: () => onCopyRelativePath(node) })

  menuItems.value = items
  menuX.value = e.clientX
  menuY.value = e.clientY
  menuOpen.value = true
}

/** Find the parent TreeNode of `child` in the tree. Returns null for root. */
function findParent(child: TreeNode): TreeNode | null {
  function search(nodes: TreeNode[]): TreeNode | null {
    for (const n of nodes) {
      if (n.children.includes(child)) return n
      if (n.children.length > 0) {
        const found = search(n.children)
        if (found) return found
      }
    }
    return null
  }
  return search(rootNodes.value)
}

async function onNewFile(dir: TreeNode) {
  const name = window.prompt('新建文件', 'untitled.txt')
  if (!name) return
  if (name.includes('/') || name.includes('\\')) {
    toast.error('文件名不能包含路径分隔符')
    return
  }
  const newPath = dir.path + (dir.path.includes('\\') ? '\\' : '/') + name
  try {
    await api.createFile(newPath)
    if (!dir.expanded) dir.expanded = true
    await reloadChildren(dir)
    toast.success(`已创建 ${name}`)
    // Focus the new file
    nextTick(() => {
      const idx = visibleRows.value.findIndex(r => r.node.path === newPath)
      if (idx >= 0) setFocus(idx)
    })
  } catch (err) {
    toast.error(`创建失败: ${(err as Error).message}`)
  }
}

async function onNewDirectory(dir: TreeNode) {
  const name = window.prompt('新建文件夹', 'new-folder')
  if (!name) return
  if (name.includes('/') || name.includes('\\')) {
    toast.error('文件夹名不能包含路径分隔符')
    return
  }
  const newPath = dir.path + (dir.path.includes('\\') ? '\\' : '/') + name
  try {
    await api.createDirectory(newPath)
    if (!dir.expanded) dir.expanded = true
    await reloadChildren(dir)
    toast.success(`已创建 ${name}`)
    nextTick(() => {
      const idx = visibleRows.value.findIndex(r => r.node.path === newPath)
      if (idx >= 0) setFocus(idx)
    })
  } catch (err) {
    toast.error(`创建失败: ${(err as Error).message}`)
  }
}

async function onRename(node: TreeNode) {
  const newName = window.prompt('重命名', node.name)
  if (!newName || newName === node.name) return
  if (newName.includes('/') || newName.includes('\\')) {
    toast.error('名称不能包含路径分隔符')
    return
  }
  const parentPath = dirname(node.path)
  const newPath = parentPath + (node.path.includes('\\') ? '\\' : '/') + newName
  try {
    await api.rename(node.path, newPath)
    const parent = findParent(node)
    const reloadTarget = parent || rootNodes.value[0]
    tabs.notifyFileRenamed(node.path, newPath)
    if (reloadTarget) await reloadChildren(reloadTarget)
    toast.success(`已重命名为 ${newName}`)
  } catch (err) {
    toast.error(`重命名失败: ${(err as Error).message}`)
  }
}

async function onDelete(node: TreeNode) {
  const confirmed = window.confirm(`确定删除 "${node.name}"${node.isDir ? ' 及其所有内容' : ''}？`)
  if (!confirmed) return
  try {
    await api.delete(node.path)
    const parent = findParent(node)
    const reloadTarget = parent || rootNodes.value[0]
    tabs.notifyFileDeleted(node.path)
    if (reloadTarget) await reloadChildren(reloadTarget)
    toast.success(`已删除 ${node.name}`)
  } catch (err) {
    toast.error(`删除失败: ${(err as Error).message}`)
  }
}

async function onCopyPath(node: TreeNode) {
  try {
    await api.copyPathToClipboard(node.path)
    toast.success('已复制路径')
  } catch (err) {
    toast.error(`复制失败: ${(err as Error).message}`)
  }
}

async function onCopyRelativePath(node: TreeNode) {
  try {
    await api.copyRelativePathToClipboard(node.path)
    toast.success('已复制相对路径')
  } catch (err) {
    toast.error(`复制失败: ${(err as Error).message}`)
  }
}

onMounted(loadRoot)

// Reload the whole tree when the workspace root changes (e.g. user opens a
// different directory via Ctrl+O after the component already mounted).
// Without this, the tree stays empty until a panel switch forces re-mount.
watch(() => workspace.root, (newRoot, oldRoot) => {
  if (newRoot !== oldRoot) {
    loadRoot()
  }
})
</script>

<template>
  <div
    class="file-tree"
    ref="treeEl"
    tabindex="0"
    role="tree"
    aria-label="文件资源管理器"
    @keydown="onTreeKeydown"
  >
    <div v-if="!workspace.root" class="tree-empty">
      <button class="open-dir-btn" @click="workspace.openDirectory()">
        打开目录
      </button>
    </div>
    <div v-else>
      <div
        v-for="(row, i) in visibleRows"
        :key="row.node.path"
        :data-idx="i"
        class="tree-row"
        :class="{ active: tabs.activeTab?.path === row.node.path, focused: i === focusedIndex }"
        :style="{ paddingLeft: row.depth * 14 + 8 + 'px' }"
        :title="row.node.name"
        role="treeitem"
        :aria-level="row.depth + 1"
        :aria-expanded="row.node.isDir ? row.node.expanded : undefined"
        :aria-selected="tabs.activeTab?.path === row.node.path"
        @click="onRowClick(i, row.node)"
        @contextmenu="onRowContextMenu($event, row.node)"
      >
        <span class="tree-arrow">
          <Loader2 v-if="row.node.loading" :size="14" class="spin" />
          <ChevronDown v-else-if="row.node.isDir && row.node.expanded" :size="14" />
          <ChevronRight v-else-if="row.node.isDir" :size="14" />
        </span>
        <span class="tree-icon">
          <FolderOpen v-if="row.node.isDir && row.node.expanded" :size="15" class="ico-dir" />
          <Folder v-else-if="row.node.isDir" :size="15" class="ico-dir" />
          <FileText v-else :size="15" :style="{ color: fileColor(row.node.name) }" />
        </span>
        <span class="tree-name">{{ row.node.name }}</span>
      </div>
    </div>

    <ContextMenu
      v-if="menuOpen"
      :items="menuItems"
      :x="menuX"
      :y="menuY"
      @close="menuOpen = false"
    />
  </div>
</template>

<style scoped>
.file-tree {
  padding: var(--space-3) 0;
  outline: none;
}

.tree-empty {
  padding: var(--space-10) var(--space-5);
  text-align: center;
}

.open-dir-btn {
  padding: var(--space-3) var(--space-5);
  background: var(--accent);
  color: #fff;
  border-radius: var(--radius-md);
  font-size: var(--font-size-ui);
  cursor: pointer;
  transition: background-color var(--duration-fast) var(--ease-out-quart);
}

.open-dir-btn:hover {
  background: var(--accent-hover);
}

.tree-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: 24px;
  padding-right: var(--space-4);
  cursor: pointer;
  color: var(--ink);
  font-size: var(--font-size-ui);
  white-space: nowrap;
  transition: background-color var(--duration-fast) var(--ease-out-quart);
}

.tree-row:hover {
  background: var(--surface-hover);
}

.tree-row.focused {
  background: var(--surface-active);
}

.tree-row.active {
  background: var(--accent-ghost);
}

.tree-row.active.focused {
  background: var(--accent-ghost);
  box-shadow: inset 2px 0 0 var(--accent);
}

.tree-arrow {
  width: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-faint);
  flex-shrink: 0;
}

.tree-icon {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.ico-dir {
  color: var(--accent);
}

.tree-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.spin {
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}
</style>
