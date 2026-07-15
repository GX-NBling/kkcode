/**
 * Typed wrapper around Wails-bound Go FileService.
 * All backend IPC goes through here for centralized error handling.
 */
import { CopyPathToClipboard, CopyRelativePathToClipboard, CreateDirectory, CreateFile, Delete, GetChildren, GetRelativePath, GetRoot, OpenDirectoryDialog, QuitApp, ReadFile, Rename, SearchInWorkspace, SetRoot, StatFile, WalkFiles, WriteFile } from '../../wailsjs/go/main/FileService'
import type { main } from '../../wailsjs/models'

export type FileNode = main.FileNode
export type FileContent = main.FileContent
export type FileMeta = main.FileMeta
export type SearchResult = main.SearchResult
export type SearchFileResult = main.SearchFileResult
export type SearchHit = main.SearchHit
export type WriteRequest = main.WriteRequest

function formatError(err: unknown): Error {
  if (err instanceof Error) return err
  const msg = String(err)
  // Wails errors often come as "Error: message" or just "message"
  return new Error(msg.replace(/^Error:\s*/i, ''))
}

export const api = {
  async openDirectoryDialog(): Promise<string> {
    try {
      return await OpenDirectoryDialog()
    } catch (e) {
      throw formatError(e)
    }
  },

  async setRoot(path: string): Promise<void> {
    try {
      await SetRoot(path)
    } catch (e) {
      throw formatError(e)
    }
  },

  async getRoot(): Promise<string> {
    try {
      return await GetRoot()
    } catch (e) {
      throw formatError(e)
    }
  },

  async getChildren(path: string): Promise<FileNode[]> {
    try {
      return await GetChildren(path)
    } catch (e) {
      throw formatError(e)
    }
  },

  async readFile(path: string): Promise<FileContent> {
    try {
      return await ReadFile(path)
    } catch (e) {
      throw formatError(e)
    }
  },

  async writeFile(req: WriteRequest): Promise<void> {
    try {
      await WriteFile(req)
    } catch (e) {
      throw formatError(e)
    }
  },

  async statFile(path: string): Promise<FileMeta> {
    try {
      return await StatFile(path)
    } catch (e) {
      throw formatError(e)
    }
  },

  async walkFiles(): Promise<FileNode[]> {
    try {
      return await WalkFiles()
    } catch (e) {
      throw formatError(e)
    }
  },

  async searchInWorkspace(query: string, caseSensitive: boolean, regex: boolean, wholeWord: boolean): Promise<SearchResult> {
    try {
      return await SearchInWorkspace(query, caseSensitive, regex, wholeWord)
    } catch (e) {
      throw formatError(e)
    }
  },

  async createFile(path: string): Promise<void> {
    try {
      await CreateFile(path)
    } catch (e) {
      throw formatError(e)
    }
  },

  async createDirectory(path: string): Promise<void> {
    try {
      await CreateDirectory(path)
    } catch (e) {
      throw formatError(e)
    }
  },

  async rename(oldPath: string, newPath: string): Promise<void> {
    try {
      await Rename(oldPath, newPath)
    } catch (e) {
      throw formatError(e)
    }
  },

  async delete(path: string): Promise<void> {
    try {
      await Delete(path)
    } catch (e) {
      throw formatError(e)
    }
  },

  async copyPathToClipboard(path: string): Promise<void> {
    try {
      await CopyPathToClipboard(path)
    } catch (e) {
      throw formatError(e)
    }
  },

  async copyRelativePathToClipboard(path: string): Promise<void> {
    try {
      await CopyRelativePathToClipboard(path)
    } catch (e) {
      throw formatError(e)
    }
  },

  async getRelativePath(path: string): Promise<string> {
    try {
      return await GetRelativePath(path)
    } catch (e) {
      throw formatError(e)
    }
  },

  async quitApp(): Promise<void> {
    try {
      await QuitApp()
    } catch (e) {
      throw formatError(e)
    }
  },
}
