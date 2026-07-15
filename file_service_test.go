package main

import (
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"testing"
)

// newTestFileService creates a FileService rooted at a temp dir.
func newTestFileService(t *testing.T) (*FileService, string) {
	t.Helper()
	dir := t.TempDir()
	f := NewFileService()
	if err := f.SetRoot(dir); err != nil {
		t.Fatalf("SetRoot: %v", err)
	}
	return f, dir
}

func writeFile(t *testing.T, path, content string) {
	t.Helper()
	if err := os.WriteFile(path, []byte(content), 0644); err != nil {
		t.Fatalf("write file: %v", err)
	}
}

func readDisk(t *testing.T, path string) string {
	t.Helper()
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("read file: %v", err)
	}
	return string(b)
}

// createSparseFile creates a file of the given size using Truncate (instant, sparse).
func createSparseFile(t *testing.T, path string, size int64) {
	t.Helper()
	f, err := os.Create(path)
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if err := f.Truncate(size); err != nil {
		f.Close()
		t.Fatalf("truncate: %v", err)
	}
	if err := f.Close(); err != nil {
		t.Fatalf("close: %v", err)
	}
}

// findOtherDrive returns an existing drive letter (e.g. "D") different from the
// drive that `current` lives on. Used for cross-drive path traversal tests on Windows.
func findOtherDrive(t *testing.T, current string) string {
	t.Helper()
	if len(current) < 2 || current[1] != ':' {
		return ""
	}
	cur := strings.ToUpper(string(current[0]))
	for c := 'A'; c <= 'Z'; c++ {
		cs := string(c)
		if cs == cur {
			continue
		}
		if _, err := os.Stat(cs + `:\`); err == nil {
			return cs
		}
	}
	return ""
}

// ---------------------------------------------------------------------------
// SetRoot
// ---------------------------------------------------------------------------

func TestSetRoot_ResolvesSymlinks(t *testing.T) {
	real := t.TempDir()
	link := filepath.Join(filepath.Dir(real), "kkcode-link-to-real")
	// Remove any leftover from a prior run.
	os.Remove(link)
	if err := os.Symlink(real, link); err != nil {
		t.Skipf("symlink not supported on this platform/config: %v", err)
	}
	defer os.Remove(link)

	f := NewFileService()
	if err := f.SetRoot(link); err != nil {
		t.Fatalf("SetRoot: %v", err)
	}
	resolved, err := filepath.EvalSymlinks(real)
	if err != nil {
		t.Fatalf("EvalSymlinks real: %v", err)
	}
	expected, err := filepath.Abs(resolved)
	if err != nil {
		t.Fatalf("Abs: %v", err)
	}
	if got := f.GetRoot(); got != expected {
		t.Errorf("root = %q, want %q", got, expected)
	}
}

func TestSetRoot_EmptyRootRejectedByGuards(t *testing.T) {
	f := NewFileService()
	// isWithinRoot must reject any path when root is unset.
	if _, err := f.isWithinRoot(t.TempDir()); err != errPathOutsideRoot {
		t.Errorf("empty root err = %v, want errPathOutsideRoot", err)
	}
}

// ---------------------------------------------------------------------------
// isWithinRoot
// ---------------------------------------------------------------------------

func TestIsWithinRoot_OutsideAndInside(t *testing.T) {
	f, dir := newTestFileService(t)

	// Parent of root is outside.
	parent := filepath.Dir(dir)
	if _, err := f.isWithinRoot(parent); err != errPathOutsideRoot {
		t.Errorf("parent err = %v, want errPathOutsideRoot", err)
	}

	// A path inside root (even if not yet existing) is allowed.
	inside := filepath.Join(dir, "sub", "file.txt")
	got, err := f.isWithinRoot(inside)
	if err != nil {
		t.Errorf("inside err = %v, want nil", err)
	}
	wantAbs, _ := filepath.Abs(filepath.Clean(inside))
	if got != wantAbs {
		t.Errorf("inside abs = %q, want %q", got, wantAbs)
	}

	// Root itself is within root.
	if _, err := f.isWithinRoot(dir); err != nil {
		t.Errorf("root self err = %v, want nil", err)
	}
}

func TestIsWithinRoot_SymlinkTraversal(t *testing.T) {
	f, dir := newTestFileService(t)

	// Create a real file outside the root.
	outsideDir := filepath.Dir(dir)
	outside := filepath.Join(outsideDir, "kkcode-outside.txt")
	os.Remove(outside)
	writeFile(t, outside, "secret")
	defer os.Remove(outside)

	// Create a symlink inside the root that points outside.
	link := filepath.Join(dir, "escape.txt")
	os.Remove(link)
	if err := os.Symlink(outside, link); err != nil {
		t.Skipf("symlink not supported on this platform/config: %v", err)
	}
	defer os.Remove(link)

	if _, err := f.isWithinRoot(link); err != errPathOutsideRoot {
		t.Errorf("symlink traversal err = %v, want errPathOutsideRoot", err)
	}

	// A symlink that points back inside the root must still be allowed.
	innerTarget := filepath.Join(dir, "real.txt")
	writeFile(t, innerTarget, "ok")
	innerLink := filepath.Join(dir, "innerlink.txt")
	os.Remove(innerLink)
	if err := os.Symlink(innerTarget, innerLink); err != nil {
		t.Skipf("symlink not supported on this platform/config: %v", err)
	}
	defer os.Remove(innerLink)
	if _, err := f.isWithinRoot(innerLink); err != nil {
		t.Errorf("inner symlink err = %v, want nil", err)
	}
}

func TestIsWithinRoot_CrossDrive(t *testing.T) {
	if runtime.GOOS != "windows" {
		t.Skip("cross-drive test is Windows-only")
	}
	f, dir := newTestFileService(t)
	other := findOtherDrive(t, dir)
	if other == "" {
		t.Skip("no other existing drive available for cross-drive test")
	}
	crossPath := other + `:\kkcode-nonexistent\file.txt`
	if _, err := f.isWithinRoot(crossPath); err != errPathOutsideRoot {
		t.Errorf("cross-drive err = %v, want errPathOutsideRoot", err)
	}
}

// ---------------------------------------------------------------------------
// GetChildren
// ---------------------------------------------------------------------------

func TestGetChildren_SortedAndFiltered(t *testing.T) {
	f, dir := newTestFileService(t)

	// Ignored dirs and hidden entries must be skipped.
	if err := os.Mkdir(filepath.Join(dir, "node_modules"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(dir, ".git"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(dir, ".hidden"), 0755); err != nil {
		t.Fatal(err)
	}
	// Visible dirs (out of alpha order to verify sorting).
	if err := os.Mkdir(filepath.Join(dir, "zdir"), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(filepath.Join(dir, "adir"), 0755); err != nil {
		t.Fatal(err)
	}
	// Visible files (out of alpha order).
	writeFile(t, filepath.Join(dir, "z.txt"), "z")
	writeFile(t, filepath.Join(dir, "a.txt"), "a")
	writeFile(t, filepath.Join(dir, ".hiddenfile"), "h")

	nodes, err := f.GetChildren(dir)
	if err != nil {
		t.Fatalf("GetChildren: %v", err)
	}

	want := []FileNode{
		{Name: "adir", IsDir: true},
		{Name: "zdir", IsDir: true},
		{Name: "a.txt", IsDir: false},
		{Name: "z.txt", IsDir: false},
	}
	if len(nodes) != len(want) {
		t.Fatalf("len = %d, want %d (nodes=%v)", len(nodes), len(want), nodes)
	}
	for i, w := range want {
		if nodes[i].Name != w.Name || nodes[i].IsDir != w.IsDir {
			t.Errorf("node[%d] = {%q, IsDir=%v}, want {%q, IsDir=%v}", i, nodes[i].Name, nodes[i].IsDir, w.Name, w.IsDir)
		}
		// Path should be the resolved absolute path joined with the name.
		wantPath := filepath.Join(f.GetRoot(), w.Name)
		if nodes[i].Path != wantPath {
			t.Errorf("node[%d].Path = %q, want %q", i, nodes[i].Path, wantPath)
		}
	}
}

func TestGetChildren_OutsideRoot(t *testing.T) {
	f, dir := newTestFileService(t)
	outside := filepath.Join(filepath.Dir(dir), "kkcode-outsidedir")
	os.Remove(outside)
	if err := os.Mkdir(outside, 0755); err != nil {
		t.Fatal(err)
	}
	defer os.Remove(outside)
	if _, err := f.GetChildren(outside); err != errPathOutsideRoot {
		t.Errorf("outside err = %v, want errPathOutsideRoot", err)
	}
}

// ---------------------------------------------------------------------------
// ReadFile
// ---------------------------------------------------------------------------

func TestReadFile_LF(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "lf.txt")
	writeFile(t, p, "line1\nline2\nline3\n")
	fc, err := f.ReadFile(p)
	if err != nil {
		t.Fatalf("ReadFile: %v", err)
	}
	if fc.Content != "line1\nline2\nline3\n" {
		t.Errorf("content = %q", fc.Content)
	}
	if fc.LineEnd != "\n" {
		t.Errorf("LineEnd = %q, want %q", fc.LineEnd, "\n")
	}
	if fc.IsBinary {
		t.Errorf("IsBinary = true, want false")
	}
	if fc.Size != int64(len("line1\nline2\nline3\n")) {
		t.Errorf("Size = %d, want %d", fc.Size, len("line1\nline2\nline3\n"))
	}
	if fc.ModTime == 0 {
		t.Errorf("ModTime = 0, want non-zero")
	}
	if fc.ReadOnly {
		t.Errorf("ReadOnly = true, want false")
	}
}

func TestReadFile_CRLF(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "crlf.txt")
	writeFile(t, p, "a\r\nb\r\nc")
	fc, err := f.ReadFile(p)
	if err != nil {
		t.Fatalf("ReadFile: %v", err)
	}
	if fc.Content != "a\r\nb\r\nc" {
		t.Errorf("content = %q", fc.Content)
	}
	if fc.LineEnd != "\r\n" {
		t.Errorf("LineEnd = %q, want %q", fc.LineEnd, "\r\n")
	}
}

func TestReadFile_Empty(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "empty.txt")
	writeFile(t, p, "")
	fc, err := f.ReadFile(p)
	if err != nil {
		t.Fatalf("ReadFile: %v", err)
	}
	if fc.Content != "" {
		t.Errorf("content = %q, want empty", fc.Content)
	}
	if fc.Size != 0 {
		t.Errorf("Size = %d, want 0", fc.Size)
	}
}

func TestReadFile_Binary(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "bin.dat")
	writeFile(t, p, "hello\x00world")
	if _, err := f.ReadFile(p); err != errBinaryFile {
		t.Errorf("binary err = %v, want errBinaryFile", err)
	}
}

func TestReadFile_Oversized(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "big.txt")
	createSparseFile(t, p, maxFileSize+1)
	if _, err := f.ReadFile(p); err != errFileTooLarge {
		t.Errorf("oversized err = %v, want errFileTooLarge", err)
	}
}

func TestReadFile_OutsideRoot(t *testing.T) {
	f, dir := newTestFileService(t)
	outside := filepath.Join(filepath.Dir(dir), "kkcode-outside-r.txt")
	os.Remove(outside)
	writeFile(t, outside, "x")
	defer os.Remove(outside)
	if _, err := f.ReadFile(outside); err != errPathOutsideRoot {
		t.Errorf("outside err = %v, want errPathOutsideRoot", err)
	}
}

// ---------------------------------------------------------------------------
// WriteFile
// ---------------------------------------------------------------------------

func TestWriteFile_BasicWithTrailing(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "w.txt")
	err := f.WriteFile(WriteRequest{Path: p, Content: "hello\nworld", LineEnd: "\n", NoTrailing: false})
	if err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	if got := readDisk(t, p); got != "hello\nworld\n" {
		t.Errorf("disk = %q, want %q", got, "hello\nworld\n")
	}
}

func TestWriteFile_NoTrailing(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "notrail.txt")
	err := f.WriteFile(WriteRequest{Path: p, Content: "abc\ndef", LineEnd: "\n", NoTrailing: true})
	if err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	if got := readDisk(t, p); got != "abc\ndef" {
		t.Errorf("disk = %q, want %q", got, "abc\ndef")
	}
}

func TestWriteFile_CRLF(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "crlf.txt")
	err := f.WriteFile(WriteRequest{Path: p, Content: "a\r\nb", LineEnd: "\r\n", NoTrailing: false})
	if err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	if got := readDisk(t, p); got != "a\r\nb\r\n" {
		t.Errorf("disk = %q, want %q", got, "a\r\nb\r\n")
	}
}

func TestWriteFile_Empty(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "empty.txt")
	err := f.WriteFile(WriteRequest{Path: p, Content: "", LineEnd: "\n", NoTrailing: false})
	if err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	if got := readDisk(t, p); got != "" {
		t.Errorf("disk = %q, want empty", got)
	}
}

func TestWriteFile_NewFileDefaultPerm(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "new.txt")
	if err := f.WriteFile(WriteRequest{Path: p, Content: "x", LineEnd: "\n", NoTrailing: true}); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	info, err := os.Stat(p)
	if err != nil {
		t.Fatalf("Stat: %v", err)
	}
	if runtime.GOOS != "windows" {
		if info.Mode().Perm() != 0644 {
			t.Errorf("perm = %v, want 0644", info.Mode().Perm())
		}
	} else {
		// On Windows, just ensure the file is writable (read-only bit clear).
		if info.Mode()&0200 == 0 {
			t.Errorf("new file should be writable, got mode %v", info.Mode())
		}
	}
}

func TestWriteFile_PreservesPermissions(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "perm.txt")
	writeFile(t, p, "old")
	if err := os.Chmod(p, 0755); err != nil {
		t.Fatalf("chmod: %v", err)
	}
	if err := f.WriteFile(WriteRequest{Path: p, Content: "new", LineEnd: "\n", NoTrailing: true}); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	info, err := os.Stat(p)
	if err != nil {
		t.Fatalf("Stat: %v", err)
	}
	if runtime.GOOS != "windows" {
		if info.Mode().Perm() != 0755 {
			t.Errorf("perm = %v, want 0755", info.Mode().Perm())
		}
	} else {
		// On Windows the relevant preserved state is the read-only bit.
		if info.Mode()&0200 == 0 {
			t.Errorf("file should remain writable, got mode %v", info.Mode())
		}
	}
}

func TestWriteFile_ReadOnlyRejected(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "ro.txt")
	writeFile(t, p, "x")
	if err := os.Chmod(p, 0444); err != nil {
		t.Fatalf("chmod: %v", err)
	}
	defer os.Chmod(p, 0644) // restore so cleanup can delete the file
	err := f.WriteFile(WriteRequest{Path: p, Content: "y", LineEnd: "\n", NoTrailing: true})
	if err != errReadOnly {
		t.Errorf("read-only err = %v, want errReadOnly", err)
	}
}

func TestWriteFile_NoLeftoverTempFiles(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "atom.txt")
	if err := f.WriteFile(WriteRequest{Path: p, Content: "data", LineEnd: "\n", NoTrailing: false}); err != nil {
		t.Fatalf("WriteFile: %v", err)
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		t.Fatalf("ReadDir: %v", err)
	}
	for _, e := range entries {
		if strings.HasPrefix(e.Name(), ".kkcode-save-") {
			t.Errorf("leftover temp file: %s", e.Name())
		}
	}
}

func TestWriteFile_OutsideRoot(t *testing.T) {
	f, dir := newTestFileService(t)
	outside := filepath.Join(filepath.Dir(dir), "kkcode-outside-w.txt")
	os.Remove(outside)
	defer os.Remove(outside)
	err := f.WriteFile(WriteRequest{Path: outside, Content: "x", LineEnd: "\n", NoTrailing: true})
	if err != errPathOutsideRoot {
		t.Errorf("outside err = %v, want errPathOutsideRoot", err)
	}
}

// ---------------------------------------------------------------------------
// StatFile
// ---------------------------------------------------------------------------

func TestStatFile_Metadata(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "stat.txt")
	writeFile(t, p, "hello")
	meta, err := f.StatFile(p)
	if err != nil {
		t.Fatalf("StatFile: %v", err)
	}
	if !meta.Exists {
		t.Errorf("Exists = false, want true")
	}
	if meta.Size != 5 {
		t.Errorf("Size = %d, want 5", meta.Size)
	}
	if meta.IsBinary {
		t.Errorf("IsBinary = true, want false")
	}
	if meta.ModTime == 0 {
		t.Errorf("ModTime = 0, want non-zero")
	}
}

func TestStatFile_Missing(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "nope.txt")
	meta, err := f.StatFile(p)
	if err != nil {
		t.Fatalf("StatFile: %v", err)
	}
	if meta.Exists {
		t.Errorf("Exists = true, want false")
	}
}

func TestStatFile_Binary(t *testing.T) {
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "bin.dat")
	writeFile(t, p, "a\x00b")
	meta, err := f.StatFile(p)
	if err != nil {
		t.Fatalf("StatFile: %v", err)
	}
	if !meta.IsBinary {
		t.Errorf("IsBinary = false, want true")
	}
}

func TestStatFile_LargeTextNotBinary(t *testing.T) {
	// A file > 4KB with no NUL bytes must be reported as non-binary and stat'd
	// via the 4KB-sampling branch.
	f, dir := newTestFileService(t)
	p := filepath.Join(dir, "large.txt")
	content := strings.Repeat("a", 8000)
	writeFile(t, p, content)
	meta, err := f.StatFile(p)
	if err != nil {
		t.Fatalf("StatFile: %v", err)
	}
	if !meta.Exists {
		t.Fatalf("Exists = false")
	}
	if meta.IsBinary {
		t.Errorf("IsBinary = true, want false")
	}
	if meta.Size != int64(len(content)) {
		t.Errorf("Size = %d, want %d", meta.Size, len(content))
	}
}

func TestStatFile_OutsideRoot(t *testing.T) {
	f, dir := newTestFileService(t)
	outside := filepath.Join(filepath.Dir(dir), "kkcode-outside-stat.txt")
	os.Remove(outside)
	defer os.Remove(outside)
	if _, err := f.StatFile(outside); err != errPathOutsideRoot {
		t.Errorf("outside err = %v, want errPathOutsideRoot", err)
	}
}

// ---------------------------------------------------------------------------
// WriteFile + ReadFile roundtrip
// ---------------------------------------------------------------------------

func TestWriteRead_Roundtrip(t *testing.T) {
	f, dir := newTestFileService(t)
	cases := []struct {
		name       string
		content    string
		lineEnd    string
		noTrailing bool
	}{
		{"lf_trailing", "line1\nline2\nline3", "\n", false},
		{"lf_notrailing", "abc\ndef", "\n", true},
		{"crlf_trailing", "a\r\nb\r\nc", "\r\n", false},
		{"crlf_notrailing", "x\r\ny", "\r\n", true},
		{"empty", "", "\n", false},
		{"single_notrailing", "hello", "\n", true},
		{"single_trailing", "hello", "\n", false},
		{"multiline_no_trailing", "alpha\nbeta\ngamma", "\n", true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			p := filepath.Join(dir, c.name+".txt")
			if err := f.WriteFile(WriteRequest{
				Path:       p,
				Content:    c.content,
				LineEnd:    c.lineEnd,
				NoTrailing: c.noTrailing,
			}); err != nil {
				t.Fatalf("WriteFile: %v", err)
			}
			fc, err := f.ReadFile(p)
			if err != nil {
				t.Fatalf("ReadFile: %v", err)
			}
			want := c.content
			if !c.noTrailing && len(c.content) > 0 {
				want += c.lineEnd
			}
			if fc.Content != want {
				t.Errorf("roundtrip content = %q, want %q", fc.Content, want)
			}
			// LineEnd detection should match what we wrote (when there's a sample).
			if want != "" && strings.Contains(want, "\r\n") {
				if fc.LineEnd != "\r\n" {
					t.Errorf("LineEnd = %q, want %q", fc.LineEnd, "\r\n")
				}
			} else if want != "" && strings.Contains(want, "\n") {
				if fc.LineEnd != "\n" {
					t.Errorf("LineEnd = %q, want %q", fc.LineEnd, "\n")
				}
			}
		})
	}
}

// ---------------------------------------------------------------------------
// Misc
// ---------------------------------------------------------------------------

func TestIsIgnoredDir(t *testing.T) {
	ignored := []string{"node_modules", "vendor", ".git", "dist", "build", "out", "__pycache__", "target", ".next", ".nuxt", ".cache", ".vscode", ".idea", "bin", "obj"}
	for _, n := range ignored {
		if !isIgnoredDir(n) {
			t.Errorf("isIgnoredDir(%q) = false, want true", n)
		}
	}
	if isIgnoredDir("src") || isIgnoredDir("pkg") {
		t.Errorf("src/pkg should not be ignored")
	}
}

func TestFileNodeShape(t *testing.T) {
	// Guard against accidental field changes (frontend binds via Wails).
	n := FileNode{Name: "a", Path: "/p/a", IsDir: false}
	if n.Name != "a" || n.Path != "/p/a" || n.IsDir != false {
		t.Errorf("FileNode shape changed: %+v", n)
	}
	_ = reflect.TypeOf(FileNode{})
}

// ---------------------------------------------------------------------------
// WalkFiles
// ---------------------------------------------------------------------------

func TestWalkFiles_RecursiveAndFiltered(t *testing.T) {
	f, dir := newTestFileService(t)

	// Build a small tree:
	//   a.go
	//   sub/b.ts
	//   sub/c.txt
	//   node_modules/ignored.js   (must be skipped)
	//   .hidden                   (must be skipped)
	writeFile(t, filepath.Join(dir, "a.go"), "package main")
	if err := os.MkdirAll(filepath.Join(dir, "sub"), 0755); err != nil {
		t.Fatalf("mkdir sub: %v", err)
	}
	writeFile(t, filepath.Join(dir, "sub", "b.ts"), "export {}")
	writeFile(t, filepath.Join(dir, "sub", "c.txt"), "hello")
	if err := os.MkdirAll(filepath.Join(dir, "node_modules"), 0755); err != nil {
		t.Fatalf("mkdir node_modules: %v", err)
	}
	writeFile(t, filepath.Join(dir, "node_modules", "ignored.js"), "// nope")
	writeFile(t, filepath.Join(dir, ".hidden"), "secret")

	nodes, err := f.WalkFiles()
	if err != nil {
		t.Fatalf("WalkFiles: %v", err)
	}

	// Collect relative names (Name field uses forward slashes).
	got := map[string]bool{}
	for _, n := range nodes {
		if n.IsDir {
			t.Errorf("WalkFiles returned a directory: %+v", n)
		}
		got[n.Name] = true
	}

	want := map[string]bool{"a.go": true, "sub/b.ts": true, "sub/c.txt": true}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("WalkFiles names = %v, want %v", got, want)
	}
}

func TestWalkFiles_EmptyRoot(t *testing.T) {
	f := NewFileService() // no SetRoot
	if _, err := f.WalkFiles(); err == nil {
		t.Errorf("WalkFiles on unset root should error")
	}
}

func TestWalkFiles_SortedByName(t *testing.T) {
	f, dir := newTestFileService(t)
	writeFile(t, filepath.Join(dir, "z.go"), "")
	writeFile(t, filepath.Join(dir, "a.go"), "")
	writeFile(t, filepath.Join(dir, "m.go"), "")

	nodes, err := f.WalkFiles()
	if err != nil {
		t.Fatalf("WalkFiles: %v", err)
	}
	if len(nodes) != 3 {
		t.Fatalf("got %d nodes, want 3", len(nodes))
	}
	if nodes[0].Name != "a.go" || nodes[1].Name != "m.go" || nodes[2].Name != "z.go" {
		t.Errorf("not sorted: %v %v %v", nodes[0].Name, nodes[1].Name, nodes[2].Name)
	}
}
