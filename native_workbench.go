package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"sync"
	"unicode"
	"unicode/utf8"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/transfer"
)

const wbLimit = 4 << 20      // inbound Agent HTTP body budget
const wbFileLimit = 16 << 20 // local file-picker budget
const wbNS = "http://www.w3.org/2000/svg"

var wbSVGFilter = []mygo.FileFilter{{Name: "SVG 矢量图", Extensions: []string{"svg"}}}
var wbChanged = errors.New("文件自选择后被外部修改、替换或移动；本次未覆盖。请检查文件，或另存为新副本。")

type workbenchChoice struct {
	Token string `json:"token"`
	Path  string `json:"path"`
	Name  string `json:"name"`
	SVG   string `json:"svg,omitempty"`
}

type wbStamp struct {
	exists bool
	info   os.FileInfo
	digest [sha256.Size]byte
}
type wbFile struct {
	workbenchChoice
	parent     *os.Root
	parentInfo os.FileInfo
	stamp      wbStamp
	confirmed  bool
}
type wbFolder struct {
	workbenchChoice
	dir  *os.Root
	info os.FileInfo
}

type wbFolderItem struct {
	Name string `json:"name"`
	Size int64  `json:"size"`
}
type wbFolderView struct {
	Token   string         `json:"token"`
	Path    string         `json:"path"`
	Files   []wbFolderItem `json:"files"`
	Limited bool           `json:"limited"`
}
type wbWindow struct {
	mu              sync.Mutex
	prompting       bool
	closed          bool
	file, candidate *wbFile
	dirs            map[string]*wbFolder
	receiver        *wbReceiver
}

// Native authority is never passed through an HTTP route. A page may use only
// transient capabilities minted after the operating-system picker selected a path.
type SketchWorkbench struct {
	mu      sync.Mutex
	windows map[*mygo.Window]*wbWindow
}

var wb = &SketchWorkbench{windows: make(map[*mygo.Window]*wbWindow)}

func init() { mygo.Bind(wb) }

func registerNativeWorkbench(w *mygo.Window) {
	st := &wbWindow{dirs: make(map[string]*wbFolder)}
	wb.mu.Lock()
	wb.windows[w] = st
	wb.mu.Unlock()
	w.OnClosed(func() {
		wb.mu.Lock()
		delete(wb.windows, w)
		wb.mu.Unlock()
		st.mu.Lock()
		defer st.mu.Unlock()
		st.closed = true
		if st.file != nil {
			_ = st.file.parent.Close()
			st.file = nil
		}
		if st.candidate != nil {
			_ = st.candidate.parent.Close()
			st.candidate = nil
		}
		for _, d := range st.dirs {
			_ = d.dir.Close()
		}
		if st.receiver != nil {
			st.receiver.stop()
			st.receiver = nil
		}
	})
}

func (svc *SketchWorkbench) caller(ctx context.Context) (*mygo.Window, *wbWindow, error) {
	if err := ctx.Err(); err != nil {
		return nil, nil, err
	}
	w := mygo.CallerWindow(ctx)
	if w == nil {
		return nil, nil, errors.New("此功能只能在本机桌面画板使用。")
	}
	u, err := url.Parse(w.Page().URL())
	if err != nil || u.User != nil || !((u.Scheme == "http" && u.Host == "mygo.localhost") || (u.Scheme == "mygo" && u.Host == "localhost")) || (u.Path != "/" && u.Path != "/index.html") {
		return nil, nil, errors.New("不是可信的画板页面。")
	}
	svc.mu.Lock()
	st := svc.windows[w]
	svc.mu.Unlock()
	if st == nil {
		return nil, nil, errors.New("当前画板没有本机文件权限。")
	}
	return w, st, nil
}

func (st *wbWindow) beginPrompt() bool {
	st.mu.Lock()
	defer st.mu.Unlock()
	if st.prompting || st.closed {
		return false
	}
	st.prompting = true
	return true
}
func (st *wbWindow) endPrompt() { st.mu.Lock(); st.prompting = false; st.mu.Unlock() }

func (svc *SketchWorkbench) Ready(ctx context.Context) (bool, error) {
	_, _, err := svc.caller(ctx)
	return err == nil, err
}

func wbToken() string           { return fmt.Sprintf("%x", randBytes(32)) }
func randBytes(size int) []byte { b := make([]byte, size); rand.Read(b); return b }

func wbValidName(name string) bool {
	if !utf8.ValidString(name) || len(name) > 240 || len(name) <= 4 || strings.TrimSpace(name) != name || !strings.EqualFold(filepath.Ext(name), ".svg") || strings.ContainsAny(name, "/\\:<>\x00\"|?*") {
		return false
	}
	base := name[:len(name)-4]
	if strings.TrimRight(base, ". ") != base || strings.TrimSpace(base) == "" || strings.HasPrefix(base, ".") {
		return false
	}
	for _, r := range name {
		if unicode.IsControl(r) || unicode.Is(unicode.Bidi_Control, r) {
			return false
		}
	}
	device := strings.ToUpper(strings.TrimRight(strings.SplitN(base, ".", 2)[0], " "))
	switch device {
	case "CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$", "CLOCK$":
		return false
	}
	if len(device) > 3 && (strings.HasPrefix(device, "COM") || strings.HasPrefix(device, "LPT")) {
		switch device[3:] {
		case "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "¹", "²", "³":
			return false
		}
	}
	return true
}

func wbSafeName(raw string) string {
	s := strings.TrimSpace(raw)
	if strings.HasSuffix(strings.ToLower(s), ".svg") {
		s = s[:len(s)-4]
	}
	var b strings.Builder
	for _, r := range s {
		if unicode.IsControl(r) || unicode.Is(unicode.Bidi_Control, r) || strings.ContainsRune("/\\:<>\"|?*", r) {
			r = '-'
		}
		if b.Len()+utf8.RuneLen(r) > 140 {
			break
		}
		b.WriteRune(r)
	}
	s = strings.Trim(b.String(), ". ")
	if s == "" {
		s = "图稿"
	}
	if !wbValidName(s + ".svg") {
		s = "图稿-" + s
	}
	return s + ".svg"
}

func wbLocalPath(p string) bool {
	if !filepath.IsAbs(p) || strings.ContainsRune(p, 0) {
		return false
	}
	if runtime.GOOS == "windows" {
		// UNC/device namespaces and alternate data streams are not local SVG paths.
		v := filepath.VolumeName(p)
		return len(v) == 2 && v[1] == ':' && !strings.Contains(p[2:], ":") && wbLocalVolume(v)
	}
	return true
}

func wbRoot(dir string) (*os.Root, os.FileInfo, error) {
	if !wbLocalPath(dir) {
		return nil, nil, errors.New("请选择本机磁盘上的普通文件夹。")
	}
	real, err := filepath.EvalSymlinks(dir)
	if err != nil || !wbLocalPath(real) {
		return nil, nil, errors.New("无法安全打开该本机文件夹。")
	}
	// An explicit picker may choose a folder through a Windows library or a
	// local shortcut. The admitted handle still points to exactly that folder.
	r, err := os.OpenRoot(real)
	if err != nil {
		return nil, nil, errors.New("没有该文件夹的访问权限。")
	}
	info, err := r.Stat(".")
	if err != nil {
		r.Close()
		return nil, nil, errors.New("无法校验该文件夹。")
	}
	actual, err := os.Stat(dir)
	if err != nil || !os.SameFile(info, actual) {
		r.Close()
		return nil, nil, wbChanged
	}
	return r, info, nil
}
func wbCheckDir(path string, before os.FileInfo) bool {
	p, err := filepath.EvalSymlinks(path)
	if err != nil || !wbLocalPath(p) {
		return false
	}
	st, err := os.Stat(p)
	return err == nil && st.IsDir() && os.SameFile(before, st)
}
func wbSVGPath(p string) (string, error) {
	if !wbLocalPath(p) || !wbValidName(filepath.Base(p)) {
		return "", errors.New("请选择本机磁盘上的普通 .svg 文件（路径和后缀不能是设备、链接或网络位置）。")
	}
	return filepath.Clean(p), nil
}

func wbRead(f *os.Root, name string) (wbStamp, []byte, error) {
	a, err := f.Lstat(name)
	if errors.Is(err, os.ErrNotExist) {
		return wbStamp{}, nil, nil
	}
	if err != nil || !a.Mode().IsRegular() || a.Size() <= 0 || a.Size() > wbFileLimit {
		return wbStamp{}, nil, errors.New("只能读写 16 MiB 以内的非空普通 SVG 文件，不跟随文件链接。")
	}
	h, err := f.Open(name)
	if err != nil {
		return wbStamp{}, nil, errors.New("未能读取选中的文件。")
	}
	defer h.Close()
	b, err := h.Stat()
	if err != nil || !os.SameFile(a, b) || !b.Mode().IsRegular() {
		return wbStamp{}, nil, wbChanged
	}
	data, err := io.ReadAll(io.LimitReader(h, wbFileLimit+1))
	if err != nil || len(data) == 0 || len(data) > wbFileLimit {
		return wbStamp{}, nil, errors.New("读取失败或文件已超过 16 MiB。")
	}
	c, err := f.Lstat(name)
	if err != nil || !os.SameFile(b, c) || c.Size() != int64(len(data)) || b.Size() != c.Size() || !b.ModTime().Equal(c.ModTime()) {
		return wbStamp{}, nil, wbChanged
	}
	return wbStamp{true, c, sha256.Sum256(data)}, data, nil
}
func wbEqual(a, b wbStamp) bool {
	return a.exists == b.exists && (!a.exists || (os.SameFile(a.info, b.info) && a.info.Size() == b.info.Size() && a.info.ModTime().Equal(b.info.ModTime()) && a.digest == b.digest))
}

func wbNewFile(path string) (*wbFile, []byte, error) {
	var err error
	path, err = wbSVGPath(path)
	if err != nil {
		return nil, nil, err
	}
	dir, info, err := wbRoot(filepath.Dir(path))
	if err != nil {
		return nil, nil, err
	}
	name := filepath.Base(path)
	stamp, data, err := wbRead(dir, name)
	if err != nil {
		dir.Close()
		return nil, nil, err
	}
	return &wbFile{workbenchChoice: workbenchChoice{Token: wbToken(), Path: path, Name: name}, parent: dir, parentInfo: info, stamp: stamp}, data, nil
}
func wbCandidate(st *wbWindow, f *wbFile) error {
	st.mu.Lock()
	defer st.mu.Unlock()
	if st.closed {
		f.parent.Close()
		return errors.New("画板已关闭。")
	}
	if st.candidate != nil {
		st.candidate.parent.Close()
	}
	st.candidate = f
	return nil
}

func (svc *SketchWorkbench) PickSave(ctx context.Context, suggested string) (*workbenchChoice, error) {
	w, st, err := svc.caller(ctx)
	if err != nil {
		return nil, err
	}
	if !st.beginPrompt() {
		return nil, errors.New("请先关闭其他文件选择窗口。")
	}
	defer st.endPrompt()
	p, err := mygo.Dialog.Save(mygo.SaveDialogOptions{Parent: w, Title: "另存 SVG", DefaultPath: wbSafeName(suggested), Filters: wbSVGFilter, CreateDirectories: true})
	if err != nil || p == "" {
		return nil, err
	}
	if err = ctx.Err(); err != nil {
		return nil, err
	}
	f, _, err := wbNewFile(p)
	if err != nil {
		return nil, err
	}
	if err = wbCandidate(st, f); err != nil {
		return nil, err
	}
	return &f.workbenchChoice, nil
}

func (svc *SketchWorkbench) PickOpen(ctx context.Context) (*workbenchChoice, error) {
	w, st, err := svc.caller(ctx)
	if err != nil {
		return nil, err
	}
	if !st.beginPrompt() {
		return nil, errors.New("请先关闭其他文件选择窗口。")
	}
	defer st.endPrompt()
	p, err := mygo.Dialog.Open(mygo.OpenDialogOptions{Parent: w, Title: "打开并关联 SVG", Filters: wbSVGFilter})
	if err != nil || len(p) == 0 {
		return nil, err
	}
	if err = ctx.Err(); err != nil {
		return nil, err
	}
	f, data, err := wbNewFile(p[0])
	if err != nil {
		return nil, err
	}
	if !f.stamp.exists {
		f.parent.Close()
		return nil, errors.New("文件已不存在。")
	}
	if err = wbCheckXML(data, false); err != nil {
		f.parent.Close()
		return nil, err
	}
	if err = wbCandidate(st, f); err != nil {
		return nil, err
	}
	item := f.workbenchChoice
	item.SVG = string(data)
	return &item, nil
}
func (svc *SketchWorkbench) AdoptFile(ctx context.Context, token string) error {
	_, st, err := svc.caller(ctx)
	if err != nil {
		return err
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	if st.candidate == nil || st.candidate.Token != token || !st.candidate.stamp.exists {
		return errors.New("本机目录或文档授权已过期。")
	}
	if st.file != nil {
		st.file.parent.Close()
	}
	st.file = st.candidate
	st.candidate = nil
	return nil
}
func (svc *SketchWorkbench) Forget(ctx context.Context, token string) error {
	_, st, err := svc.caller(ctx)
	if err != nil {
		return err
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	if st.file != nil && st.file.Token == token {
		st.file.parent.Close()
		st.file = nil
	}
	if st.candidate != nil && st.candidate.Token == token {
		st.candidate.parent.Close()
		st.candidate = nil
	}
	return nil
}

// stage the desired data in a unique sibling, atomically rename it in-place
// for an existing approved SVG, or publish an exclusive hard link for a new
// file. Never truncate the destination. GC owns only the temporary sibling.
func wbWrite(root *os.Root, name string, before wbStamp, data []byte, check func() error) (wbStamp, error) {
	if err := check(); err != nil {
		return wbStamp{}, err
	}
	mode := os.FileMode(0644)
	if before.exists {
		mode = before.info.Mode().Perm()
	}
	stage := ".sketchpad-" + wbToken()[:20] + ".tmp"
	h, err := root.OpenFile(stage, os.O_CREATE|os.O_WRONLY|os.O_EXCL, mode)
	if err != nil {
		return wbStamp{}, errors.New("无法在目标文件夹创建暂存文件；原 SVG 未改变。")
	}
	defer root.Remove(stage) // random name, not user input
	n, err := h.Write(data)
	if err == nil && n != len(data) {
		err = io.ErrShortWrite
	}
	if err == nil {
		err = h.Sync()
	}
	if closeErr := h.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return wbStamp{}, errors.New("写入或同步暂存文件失败；原 SVG 未改变。")
	}
	if err = check(); err != nil {
		return wbStamp{}, err
	}
	now, _, err := wbRead(root, name)
	if err != nil || !wbEqual(before, now) {
		return wbStamp{}, wbChanged
	}
	if err = check(); err != nil {
		return wbStamp{}, err
	}
	if before.exists {
		err = root.Rename(stage, name)
	} else {
		err = root.Link(stage, name)
	} // no replace on creation
	if errors.Is(err, os.ErrExist) {
		return wbStamp{}, wbChanged
	}
	if err != nil {
		return wbStamp{}, errors.New("该磁盘不支持安全落盘、文件正被占用或没有写入权限；未执行覆盖。")
	}
	actual, _, err := wbRead(root, name)
	if err != nil || !actual.exists || actual.digest != sha256.Sum256(data) {
		return wbStamp{}, errors.New("提交后无法核验文件，请检查磁盘上的 SVG；不会继续覆盖。")
	}
	return actual, nil
}

func (svc *SketchWorkbench) SaveSVG(ctx context.Context, token string, svg string) (*workbenchChoice, error) {
	w, st, err := svc.caller(ctx)
	if err != nil {
		return nil, err
	}
	data := []byte(svg)
	if err = wbCheckXML(data, true); err != nil {
		return nil, err
	}
	if !st.beginPrompt() {
		return nil, errors.New("另一个本机操作尚未结束。")
	}
	defer st.endPrompt()
	st.mu.Lock()
	f := st.file
	if st.candidate != nil && st.candidate.Token == token {
		f = st.candidate
	}
	st.mu.Unlock()
	if f == nil || f.Token != token {
		return nil, errors.New("当前画布未关联有效路径；请另存 SVG。")
	}
	if f.stamp.exists && !f.confirmed {
		r, e := mygo.Dialog.Message(mygo.MessageOptions{
			Parent: w, Type: mygo.MessageWarning, Title: "确认覆盖 SVG", Message: "首次覆盖你选中的 SVG？", Detail: f.Path,
			Buttons: []string{"取消", "覆盖这一个 SVG"}, DefaultButton: 0, CancelButton: 0, DestructiveButtons: []int{1},
		})
		if e != nil || r.Button != 1 {
			return nil, e
		}
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	if st.closed || (st.file != f && st.candidate != f) {
		return nil, errors.New("文件授权已结束，请重新另存。")
	}
	check := func() error {
		if err := ctx.Err(); err != nil {
			return err
		}
		if !wbCheckDir(filepath.Dir(f.Path), f.parentInfo) {
			return wbChanged
		}
		return nil
	}
	after, err := wbWrite(f.parent, f.Name, f.stamp, data, check)
	if err != nil {
		return nil, err
	}
	f.stamp = after
	f.confirmed = true
	if st.candidate == f {
		if st.file != nil {
			st.file.parent.Close()
		}
		st.file = f
		st.candidate = nil
	}
	return &f.workbenchChoice, nil
}

func wbCheckXML(data []byte, clean bool) error {
	if len(data) == 0 || len(data) > wbFileLimit || !utf8.Valid(data) {
		return errors.New("需要 16 MiB 以内的 UTF-8 SVG。")
	}
	input := bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf})
	dec := xml.NewDecoder(bytes.NewReader(input))
	var rootFound, doctype bool
	var n, depth int
	for {
		token, err := dec.Token()
		if err == io.EOF {
			break
		}
		if err != nil {
			return errors.New("不是格式正确的 UTF-8 SVG。")
		}
		n++
		if n > 200000 {
			return errors.New("SVG 结构过于复杂。")
		}
		switch t := token.(type) {
		case xml.StartElement:
			if depth == 0 {
				if rootFound || t.Name.Local != "svg" || (t.Name.Space != wbNS && (clean || t.Name.Space != "")) {
					return errors.New("只接受单根 SVG 文档。")
				}
				rootFound = true
			}
			depth++
			if depth > 120 {
				return errors.New("SVG 嵌套过深。")
			}
		case xml.EndElement:
			depth--
		case xml.CharData:
			if depth == 0 && len(bytes.TrimSpace(t)) != 0 {
				return errors.New("SVG 根节点外不能有内容。")
			}
		case xml.Directive:
			// Permit the harmless external-only SVG prolog of ordinary tools.
			// Go never resolves it, and the editor also strips it before parsing.
			d := strings.Fields(string(t))
			if clean || doctype || rootFound || len(d) < 2 || d[0] != "DOCTYPE" || d[1] != "svg" || strings.ContainsAny(string(t), "[]") {
				return errors.New("仅支持无实体定义的 SVG。")
			}
			doctype = true
		case xml.ProcInst:
			if rootFound || t.Target != "xml" {
				return errors.New("不支持 SVG 处理指令。")
			}
		}
	}
	if !rootFound || depth != 0 {
		return errors.New("SVG 文档不完整。")
	}
	return nil
}

func wbFolderKind(kind string) bool { return kind == "template" || kind == "icon" }
func (svc *SketchWorkbench) PickFolder(ctx context.Context, kind string) (*wbFolderView, error) {
	w, st, err := svc.caller(ctx)
	if err != nil {
		return nil, err
	}
	if !wbFolderKind(kind) {
		return nil, errors.New("未知的本机库类型。")
	}
	if !st.beginPrompt() {
		return nil, errors.New("请先关闭其他文件选择窗口。")
	}
	defer st.endPrompt()
	title := "选择 SVG 模板文件夹"
	if kind == "icon" {
		title = "选择 SVG 图标文件夹"
	}
	p, err := mygo.Dialog.Open(mygo.OpenDialogOptions{Parent: w, Title: title, Directory: true, CreateDirectories: true})
	if err != nil || len(p) == 0 {
		return nil, err
	}
	if err = ctx.Err(); err != nil {
		return nil, err
	}
	dir, info, err := wbRoot(p[0])
	if err != nil {
		return nil, err
	}
	f := &wbFolder{workbenchChoice: workbenchChoice{Token: wbToken(), Path: filepath.Clean(p[0])}, dir: dir, info: info}
	st.mu.Lock()
	defer st.mu.Unlock()
	if st.closed {
		dir.Close()
		return nil, errors.New("画板已关闭。")
	}
	view, err := wbList(f)
	if err != nil {
		dir.Close()
		return nil, err
	}
	if old := st.dirs[kind]; old != nil {
		old.dir.Close()
	}
	st.dirs[kind] = f
	return view, nil
}
func wbList(f *wbFolder) (*wbFolderView, error) {
	if !wbCheckDir(f.Path, f.info) {
		return nil, wbChanged
	}
	fd, err := f.dir.Open(".")
	if err != nil {
		return nil, errors.New("无法打开已授权的文件夹。")
	}
	defer fd.Close()
	entries, err := fd.ReadDir(4097)
	if err != nil && err != io.EOF {
		return nil, errors.New("无法列出文件夹。")
	}
	items := make([]wbFolderItem, 0, min(len(entries), 256))
	limited := len(entries) > 4096
	for _, entry := range entries {
		if !entry.Type().IsRegular() || !wbValidName(entry.Name()) {
			continue
		}
		if len(items) >= 256 {
			limited = true
			break
		}
		i, e := entry.Info()
		if e != nil || !i.Mode().IsRegular() || i.Size() <= 0 || i.Size() > wbFileLimit {
			continue
		}
		items = append(items, wbFolderItem{entry.Name(), i.Size()})
	}
	slices.SortFunc(items, func(x, y wbFolderItem) int {
		if cmp := strings.Compare(strings.ToLower(x.Name), strings.ToLower(y.Name)); cmp != 0 {
			return cmp
		}
		return strings.Compare(x.Name, y.Name)
	})
	return &wbFolderView{Token: f.Token, Path: f.Path, Files: items, Limited: limited}, nil
}
func (svc *SketchWorkbench) Folder(ctx context.Context, kind string) (*wbFolderView, error) {
	_, st, err := svc.caller(ctx)
	if err != nil {
		return nil, err
	}
	if !wbFolderKind(kind) {
		return nil, errors.New("未知的本机库类型。")
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	if f := st.dirs[kind]; f != nil {
		return wbList(f)
	}
	return nil, nil
}
func (svc *SketchWorkbench) ForgetFolder(ctx context.Context, kind string, token string) error {
	_, st, err := svc.caller(ctx)
	if err != nil {
		return err
	}
	if !wbFolderKind(kind) {
		return errors.New("未知的本机库类型。")
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	if f := st.dirs[kind]; f != nil && f.Token == token {
		f.dir.Close()
		delete(st.dirs, kind)
	}
	return nil
}
func (svc *SketchWorkbench) FolderSVG(ctx context.Context, kind, token, name string) (string, error) {
	_, st, err := svc.caller(ctx)
	if err != nil {
		return "", err
	}
	if !wbFolderKind(kind) || !wbValidName(name) {
		return "", errors.New("只接受当前文件夹中的普通 .svg 文件名。")
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	f := st.dirs[kind]
	if f == nil || f.Token != token || !wbCheckDir(f.Path, f.info) {
		return "", errors.New("本机文件夹授权已变化，请重新选择。")
	}
	stamp, b, err := wbRead(f.dir, name)
	if err != nil {
		return "", err
	}
	if !stamp.exists {
		return "", errors.New("该 SVG 已不存在，请刷新列表。")
	}
	if err = wbCheckXML(b, false); err != nil {
		return "", err
	}
	return string(b), nil
}
func (svc *SketchWorkbench) AddFolderSVG(ctx context.Context, kind, token, name, svg string) (string, error) {
	_, st, err := svc.caller(ctx)
	if err != nil {
		return "", err
	}
	if !wbFolderKind(kind) {
		return "", errors.New("未知的本机库类型。")
	}
	data := []byte(svg)
	if err = wbCheckXML(data, true); err != nil {
		return "", err
	}
	name = wbSafeName(name)
	st.mu.Lock()
	defer st.mu.Unlock()
	f := st.dirs[kind]
	if f == nil || f.Token != token {
		return "", errors.New("本机文件夹授权已变化。")
	}
	check := func() error {
		if err := ctx.Err(); err != nil {
			return err
		}
		if !wbCheckDir(f.Path, f.info) {
			return wbChanged
		}
		return nil
	}
	if _, err = wbWrite(f.dir, name, wbStamp{}, data, check); errors.Is(err, wbChanged) {
		return "", errors.New("目标文件已存在或文件夹已变化；未覆盖。请换个名字或重新选择文件夹。")
	}
	return name, err
}
func (svc *SketchWorkbench) CopyReceiver(ctx context.Context) error {
	_, st, err := svc.caller(ctx)
	if err != nil {
		return err
	}
	st.mu.Lock()
	r := st.receiver
	st.mu.Unlock()
	if r == nil {
		return errors.New("先开启本轮接收。")
	}
	info := r.details()
	return mygo.Clipboard.Write(transfer.TextData("SKETCHPAD_RECEIVE_URL="+info.URL+"\nSKETCHPAD_RECEIVE_TOKEN="+info.Token), mygo.ClipboardOptions{Concealed: true})
}
