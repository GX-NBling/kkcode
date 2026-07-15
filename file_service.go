package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"

	"github.com/wailsapp/wails/v2/pkg/runtime"
)

// Errors
var (
	errPathOutsideRoot = errors.New("路径在工作区之外")
	errFileTooLarge    = errors.New("文件过大（超过 50MB 限制）")
	errBinaryFile      = errors.New("不支持打开二进制文件")
	errReadOnly        = errors.New("文件只读")
)

const maxFileSize = 50 * 1024 * 1024 // 50MB - CM6 holds doc in frontend, cap memory

// FileNode 文件树节点
type FileNode struct {
	Name  string
	Path  string
	IsDir bool
}

// FileContent 读文件结果
type FileContent struct {
	Path     string
	Content  string
	LineEnd  string // "\n" or "\r\n"
	Size     int64
	ModTime  int64 // unix nano
	IsBinary bool
	ReadOnly bool
}

// WriteRequest 写文件请求
type WriteRequest struct {
	Path       string
	Content    string
	LineEnd    string
	NoTrailing bool
}

// FileMeta 文件元信息（用于外部修改检测）
type FileMeta struct {
	Size     int64
	ModTime  int64 // unix nano
	IsBinary bool
	Exists   bool
}

type FileService struct {
	ctx      context.Context
	root     string
	quitting bool
	mu       sync.RWMutex
}

func NewFileService() *FileService {
	return &FileService{}
}

func (f *FileService) SetContext(ctx context.Context) {
	f.ctx = ctx
}

func (f *FileService) OpenDirectoryDialog() (string, error) {
	path, err := runtime.OpenDirectoryDialog(f.ctx, runtime.OpenDialogOptions{
		Title: "选择工作区目录",
	})
	if err != nil {
		return "", err
	}
	if path != "" {
		if err := f.SetRoot(path); err != nil {
			return "", err
		}
	}
	return path, nil
}

// SetRoot sets workspace root, resolving symlinks to prevent path traversal attacks.
func (f *FileService) SetRoot(path string) error {
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil {
		return err
	}
	abs, err := filepath.Abs(resolved)
	if err != nil {
		return err
	}
	f.mu.Lock()
	f.root = abs
	f.mu.Unlock()
	return nil
}

func (f *FileService) GetRoot() string {
	f.mu.RLock()
	defer f.mu.RUnlock()
	return f.root
}

// isWithinRoot validates path is inside root AFTER resolving symlinks.
// This prevents symlink-based path traversal attacks.
func (f *FileService) isWithinRoot(path string) (string, error) {
	f.mu.RLock()
	root := f.root
	f.mu.RUnlock()
	if root == "" {
		return "", errPathOutsideRoot
	}

	// Resolve symlinks in the path. If the path doesn't exist yet, resolve as far as possible.
	resolved, err := filepath.EvalSymlinks(path)
	if err != nil {
		// If file doesn't exist yet (for write), clean the path and check
		if os.IsNotExist(err) {
			resolved = filepath.Clean(path)
		} else {
			return "", err
		}
	}
	abs, err := filepath.Abs(resolved)
	if err != nil {
		return "", err
	}

	rel, err := filepath.Rel(root, abs)
	if err != nil {
		return "", errPathOutsideRoot
	}
	if rel == ".." || strings.HasPrefix(rel, ".."+string(filepath.Separator)) {
		return "", errPathOutsideRoot
	}
	// Also reject absolute paths on different drive (Windows)
	if filepath.IsAbs(rel) {
		return "", errPathOutsideRoot
	}
	return abs, nil
}

// GetChildren lists directory children. Symlink-safe via isWithinRoot.
func (f *FileService) GetChildren(path string) ([]FileNode, error) {
	abs, err := f.isWithinRoot(path)
	if err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(abs)
	if err != nil {
		return nil, err
	}
	var dirs, files []FileNode
	for _, e := range entries {
		name := e.Name()
		if strings.HasPrefix(name, ".") {
			continue
		}
		if e.IsDir() && isIgnoredDir(name) {
			continue
		}
		node := FileNode{
			Name:  name,
			Path:  filepath.Join(abs, name),
			IsDir: e.IsDir(),
		}
		if e.IsDir() {
			dirs = append(dirs, node)
		} else {
			files = append(files, node)
		}
	}
	sort.Slice(dirs, func(i, j int) bool { return dirs[i].Name < dirs[j].Name })
	sort.Slice(files, func(i, j int) bool { return files[i].Name < files[j].Name })
	return append(dirs, files...), nil
}

func isIgnoredDir(name string) bool {
	switch name {
	case "node_modules", "vendor", ".git", "dist", "build", "out", "__pycache__", "target", ".next", ".nuxt", ".cache", ".vscode", ".idea", "bin", "obj":
		return true
	}
	return false
}

// walkFilesMax caps the number of files returned by WalkFiles to bound memory
// and latency on huge monorepos.
const walkFilesMax = 20000

// WalkFiles recursively walks the workspace root and returns all files (no dirs).
// Name is the path relative to root (forward slashes); Path is absolute.
// Ignores common build/dependency directories. Capped at walkFilesMax entries.
func (f *FileService) WalkFiles() ([]FileNode, error) {
	f.mu.RLock()
	root := f.root
	f.mu.RUnlock()
	if root == "" {
		return nil, errors.New("未打开工作区")
	}

	var nodes []FileNode
	err := filepath.Walk(root, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return nil // skip unreadable entries
		}
		name := info.Name()
		if info.IsDir() {
			if path != root && (strings.HasPrefix(name, ".") || isIgnoredDir(name)) {
				return filepath.SkipDir
			}
			return nil
		}
		// Skip dotfiles
		if strings.HasPrefix(name, ".") {
			return nil
		}
		rel, err := filepath.Rel(root, path)
		if err != nil {
			return nil
		}
		// Use forward slashes for cross-platform display
		rel = filepath.ToSlash(rel)
		nodes = append(nodes, FileNode{
			Name:  rel,
			Path:  path,
			IsDir: false,
		})
		if len(nodes) >= walkFilesMax {
			return filepath.SkipDir
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	// Sort by relative path for stable display
	sort.Slice(nodes, func(i, j int) bool { return nodes[i].Name < nodes[j].Name })
	return nodes, nil
}

// ReadFile reads a file efficiently. Memory-conscious: reads via bufio.Reader
// with a single allocation, samples first 4KB for line-end + binary detection.
func (f *FileService) ReadFile(path string) (*FileContent, error) {
	abs, err := f.isWithinRoot(path)
	if err != nil {
		return nil, err
	}

	info, err := os.Stat(abs)
	if err != nil {
		return nil, err
	}
	if info.Size() > maxFileSize {
		return nil, errFileTooLarge
	}

	// Check write permission
	readOnly := false
	if info.Mode()&0200 == 0 {
		readOnly = true
	}

	file, err := os.Open(abs)
	if err != nil {
		return nil, err
	}
	defer file.Close()

	// Read all content in one pass (file is <= 50MB, acceptable)
	data, err := io.ReadAll(file)
	if err != nil {
		return nil, err
	}

	// Binary detection: scan for NUL byte
	isBin := false
	for _, b := range data {
		if b == 0 {
			isBin = true
			break
		}
	}
	if isBin {
		return nil, errBinaryFile
	}

	content := string(data)

	// Line ending detection: sample first 4KB only
	sampleEnd := 4096
	if len(data) < sampleEnd {
		sampleEnd = len(data)
	}
	sample := string(data[:sampleEnd])
	lineEnd := "\n"
	if strings.Contains(sample, "\r\n") {
		lineEnd = "\r\n"
	}

	return &FileContent{
		Path:     abs,
		Content:  content,
		LineEnd:  lineEnd,
		Size:     info.Size(),
		ModTime:  info.ModTime().UnixNano(),
		IsBinary: false,
		ReadOnly: readOnly,
	}, nil
}

// WriteFile writes atomically: temp file in same dir, fsync, rename.
// Preserves original file permissions. Symlink-safe.
func (f *FileService) WriteFile(req WriteRequest) error {
	abs, err := f.isWithinRoot(req.Path)
	if err != nil {
		return err
	}

	// Get original file mode (if exists) to preserve permissions
	mode := os.FileMode(0644)
	if info, err := os.Stat(abs); err == nil {
		mode = info.Mode()
		// Check write permission
		if mode&0200 == 0 {
			return errReadOnly
		}
	}

	dir := filepath.Dir(abs)

	// Create temp file in same directory (ensures same filesystem for rename)
	tmp, err := os.CreateTemp(dir, ".kkcode-save-*.tmp")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()

	// Write content
	if _, err := tmp.WriteString(req.Content); err != nil {
		tmp.Close()
		os.Remove(tmpName)
		return err
	}

	// Write trailing newline if needed
	if !req.NoTrailing && len(req.Content) > 0 {
		if _, err := tmp.WriteString(req.LineEnd); err != nil {
			tmp.Close()
			os.Remove(tmpName)
			return err
		}
	}

	// fsync to ensure data is on disk before rename
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		os.Remove(tmpName)
		return err
	}

	if err := tmp.Close(); err != nil {
		os.Remove(tmpName)
		return err
	}

	// Set the same permissions as original file
	if err := os.Chmod(tmpName, mode); err != nil {
		os.Remove(tmpName)
		return err
	}

	// Atomic rename
	if err := os.Rename(tmpName, abs); err != nil {
		os.Remove(tmpName)
		return err
	}

	return nil
}

// StatFile returns file metadata. Used for external modification detection.
func (f *FileService) StatFile(path string) (*FileMeta, error) {
	abs, err := f.isWithinRoot(path)
	if err != nil {
		return nil, err
	}
	info, err := os.Stat(abs)
	if err != nil {
		if os.IsNotExist(err) {
			return &FileMeta{Exists: false}, nil
		}
		return nil, err
	}

	isBin := false
	if info.Size() > 0 && info.Size() <= 4096 {
		// Small file: check for binary
		data, err := os.ReadFile(abs)
		if err == nil {
			for _, b := range data {
				if b == 0 {
					isBin = true
					break
				}
			}
		}
	} else if info.Size() > 4096 {
		// Large file: sample first 4KB
		file, err := os.Open(abs)
		if err == nil {
			head := make([]byte, 4096)
			n, _ := io.ReadFull(file, head)
			file.Close()
			for i := 0; i < n; i++ {
				if head[i] == 0 {
					isBin = true
					break
				}
			}
		}
	}

	return &FileMeta{
		Size:     info.Size(),
		ModTime:  info.ModTime().UnixNano(),
		IsBinary: isBin,
		Exists:   true,
	}, nil
}

// keep time import referenced for documentation clarity of unix nano semantics
// (time intentionally not imported; ModTime uses info.ModTime().UnixNano())

// ===== Workspace search =====

// SearchHit is a single match within a file.
type SearchHit struct {
	Line       int    // 1-based line number
	Col        int    // 1-based column (byte offset into line + 1)
	Text       string // line content, capped at 300 chars centered on match
	MatchStart int    // 0-based offset into Text where match begins
	MatchLen   int    // length of matched text in Text
}

// SearchFileResult groups hits by file.
type SearchFileResult struct {
	Path    string // absolute path
	RelPath string // path relative to root, forward slashes
	Hits    []SearchHit
}

// SearchResult is the complete workspace search response.
type SearchResult struct {
	Files     []SearchFileResult
	Total     int  // total hit count across all files
	Truncated bool // true if hit cap was reached
}

const (
	searchMaxHits     = 1000            // cap total matches to bound response size
	searchMaxFileSize = 1 * 1024 * 1024 // skip files larger than 1MB
	searchMaxLineLen  = 300             // cap per-line text length in response
)

// SearchInWorkspace searches all (non-ignored, non-binary) files in the
// workspace root for the given query. Supports literal/regex, case sensitivity,
// and whole-word matching. Results are grouped by file and capped at
// searchMaxHits total hits.
func (f *FileService) SearchInWorkspace(query string, caseSensitive bool, regex bool, wholeWord bool) (*SearchResult, error) {
	f.mu.RLock()
	root := f.root
	f.mu.RUnlock()
	if root == "" {
		return nil, errors.New("未打开工作区")
	}
	if query == "" {
		return &SearchResult{}, nil
	}

	var pattern *regexp.Regexp
	if regex {
		var err error
		pattern, err = regexp.Compile(query)
		if err != nil {
			return nil, fmt.Errorf("正则表达式无效: %w", err)
		}
	}

	// For literal case-insensitive search, lower-case the query once
	literalQuery := query
	if !caseSensitive && !regex {
		literalQuery = strings.ToLower(query)
	}

	result := &SearchResult{}
	totalHits := 0

	walkErr := filepath.Walk(root, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return nil // skip unreadable entries
		}
		name := info.Name()
		if info.IsDir() {
			if path != root && (strings.HasPrefix(name, ".") || isIgnoredDir(name)) {
				return filepath.SkipDir
			}
			return nil
		}
		if strings.HasPrefix(name, ".") {
			return nil
		}
		if info.Size() > searchMaxFileSize {
			return nil
		}
		if totalHits >= searchMaxHits {
			result.Truncated = true
			return filepath.SkipDir
		}

		data, readErr := os.ReadFile(path)
		if readErr != nil {
			return nil
		}
		// Binary check: skip files containing NUL bytes
		for _, b := range data {
			if b == 0 {
				return nil
			}
		}

		rel, relErr := filepath.Rel(root, path)
		if relErr != nil {
			return nil
		}
		rel = filepath.ToSlash(rel)

		hits := searchContent(string(data), literalQuery, pattern, caseSensitive, regex, wholeWord)
		if len(hits) == 0 {
			return nil
		}

		// Respect cap
		remaining := searchMaxHits - totalHits
		if len(hits) > remaining {
			hits = hits[:remaining]
			result.Truncated = true
		}

		result.Files = append(result.Files, SearchFileResult{
			Path:    path,
			RelPath: rel,
			Hits:    hits,
		})
		totalHits += len(hits)
		return nil
	})

	if walkErr != nil {
		return nil, walkErr
	}
	result.Total = totalHits
	return result, nil
}

// searchContent scans content line-by-line and returns all matches.
func searchContent(content, literalQuery string, pattern *regexp.Regexp, caseSensitive, regex, wholeWord bool) []SearchHit {
	var hits []SearchHit
	lines := strings.Split(content, "\n")
	for i, line := range lines {
		line = strings.TrimSuffix(line, "\r")
		if line == "" {
			continue
		}

		var matches [][2]int // [start, end] pairs
		if regex {
			for _, m := range pattern.FindAllStringIndex(line, -1) {
				matches = append(matches, [2]int{m[0], m[1]})
			}
		} else {
			haystack := line
			if !caseSensitive {
				haystack = strings.ToLower(line)
			}
			start := 0
			for {
				idx := strings.Index(haystack[start:], literalQuery)
				if idx < 0 {
					break
				}
				ms := start + idx
				me := ms + len(literalQuery)
				matches = append(matches, [2]int{ms, me})
				if me >= len(haystack) {
					break
				}
				start = me
			}
		}

		for _, m := range matches {
			if wholeWord && !isWordBoundary(line, m[0], m[1]) {
				continue
			}
			hits = append(hits, makeHit(i+1, m[0]+1, line, m[0], m[1]-m[0]))
		}
	}
	return hits
}

// isWordBoundary returns true if the match [start, end) is bounded by
// non-word characters (or string edges) on both sides.
func isWordBoundary(s string, start, end int) bool {
	if start > 0 && isWordChar(s[start-1]) {
		return false
	}
	if end < len(s) && isWordChar(s[end]) {
		return false
	}
	return true
}

func isWordChar(b byte) bool {
	return (b >= 'a' && b <= 'z') || (b >= 'A' && b <= 'Z') || (b >= '0' && b <= '9') || b == '_'
}

// makeHit builds a SearchHit, capping line text length centered on the match.
func makeHit(line, col int, text string, matchStart, matchLen int) SearchHit {
	if len(text) <= searchMaxLineLen {
		return SearchHit{
			Line:       line,
			Col:        col,
			Text:       text,
			MatchStart: matchStart,
			MatchLen:   matchLen,
		}
	}
	// Window centered on match
	half := searchMaxLineLen / 2
	winStart := matchStart - half
	if winStart < 0 {
		winStart = 0
	}
	winEnd := winStart + searchMaxLineLen
	if winEnd > len(text) {
		winEnd = len(text)
		winStart = winEnd - searchMaxLineLen
		if winStart < 0 {
			winStart = 0
		}
	}
	adjStart := matchStart - winStart
	prefix := ""
	suffix := ""
	if winStart > 0 {
		prefix = "…"
		adjStart++ // account for ellipsis char
	}
	if winEnd < len(text) {
		suffix = "…"
	}
	return SearchHit{
		Line:       line,
		Col:        col,
		Text:       prefix + text[winStart:winEnd] + suffix,
		MatchStart: adjStart,
		MatchLen:   matchLen,
	}
}

// ===== File operations (new / rename / delete / copy path) =====

var errAlreadyExists = errors.New("路径已存在")

// CreateFile creates an empty file. Errors if the path already exists.
// Parent directory must already exist (frontend ensures this by only
// offering "new file" inside an existing directory).
func (f *FileService) CreateFile(path string) error {
	abs, err := f.isWithinRoot(path)
	if err != nil {
		return err
	}
	if _, err := os.Stat(abs); err == nil {
		return errAlreadyExists
	} else if !os.IsNotExist(err) {
		return err
	}
	file, err := os.OpenFile(abs, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0644)
	if err != nil {
		return err
	}
	return file.Close()
}

// CreateDirectory creates a new directory. Errors if it already exists.
func (f *FileService) CreateDirectory(path string) error {
	abs, err := f.isWithinRoot(path)
	if err != nil {
		return err
	}
	if _, err := os.Stat(abs); err == nil {
		return errAlreadyExists
	} else if !os.IsNotExist(err) {
		return err
	}
	return os.Mkdir(abs, 0755)
}

// Rename moves/renames a file or directory. Errors if the target already
// exists (avoids silent overwrite). Symlink-safe via isWithinRoot on both ends.
func (f *FileService) Rename(oldPath, newPath string) error {
	oldAbs, err := f.isWithinRoot(oldPath)
	if err != nil {
		return err
	}
	newAbs, err := f.isWithinRoot(newPath)
	if err != nil {
		return err
	}
	if _, err := os.Stat(newAbs); err == nil {
		return errAlreadyExists
	} else if !os.IsNotExist(err) {
		return err
	}
	return os.Rename(oldAbs, newAbs)
}

// Delete removes a file or recursively removes a directory. Refuses to
// delete the workspace root itself.
func (f *FileService) Delete(path string) error {
	abs, err := f.isWithinRoot(path)
	if err != nil {
		return err
	}
	f.mu.RLock()
	root := f.root
	f.mu.RUnlock()
	if abs == root {
		return errors.New("不能删除工作区根目录")
	}
	info, err := os.Stat(abs)
	if err != nil {
		return err
	}
	if info.IsDir() {
		return os.RemoveAll(abs)
	}
	return os.Remove(abs)
}

// CopyPathToClipboard copies the given absolute path to the system clipboard.
func (f *FileService) CopyPathToClipboard(path string) error {
	abs, err := f.isWithinRoot(path)
	if err != nil {
		return err
	}
	return runtime.ClipboardSetText(f.ctx, abs)
}

// GetRelativePath returns the path relative to workspace root (forward slashes).
// Used by the file tree context menu's "copy relative path" action.
func (f *FileService) GetRelativePath(path string) (string, error) {
	abs, err := f.isWithinRoot(path)
	if err != nil {
		return "", err
	}
	f.mu.RLock()
	root := f.root
	f.mu.RUnlock()
	rel, err := filepath.Rel(root, abs)
	if err != nil {
		return "", err
	}
	return filepath.ToSlash(rel), nil
}

// CopyRelativePathToClipboard copies the workspace-relative path to the clipboard.
func (f *FileService) CopyRelativePathToClipboard(path string) error {
	rel, err := f.GetRelativePath(path)
	if err != nil {
		return err
	}
	return runtime.ClipboardSetText(f.ctx, rel)
}

// QuitApp sets the quitting flag so OnBeforeClose lets the window close,
// then calls runtime.Quit to terminate the application.
func (f *FileService) QuitApp() {
	f.mu.Lock()
	f.quitting = true
	f.mu.Unlock()
	runtime.Quit(f.ctx)
}

// IsQuitting reports whether the app is in the process of quitting.
// Called by the OnBeforeClose handler to decide whether to block the close.
func (f *FileService) IsQuitting() bool {
	f.mu.RLock()
	defer f.mu.RUnlock()
	return f.quitting
}
