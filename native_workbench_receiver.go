package main

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/egoist/mygo"
)

const wbReceivePath = "/v1/svg"
const wbInboxLimit = 8
const wbInboxBytes = 12 << 20

type wbInboxItem struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Size int    `json:"size"`
	At   int64  `json:"at"`
	SVG  string `json:"svg,omitempty"`
}
type wbReceiveInfo struct {
	URL   string        `json:"url"`
	Token string        `json:"token"`
	Items []wbInboxItem `json:"items"`
	Wake  bool          `json:"wake"`
}
type wbReceiver struct {
	mu          sync.Mutex
	host, token string
	items       []wbInboxItem
	total       int
	closed      bool
	allowWake   bool
	lastWake    time.Time
	onWake      func()
	server      *http.Server
	slots       chan struct{}
}

func wbStartReceiver() (*wbReceiver, error) {
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		return nil, errors.New("无法创建本机接收端口。")
	}
	r := &wbReceiver{host: ln.Addr().String(), token: wbToken(), slots: make(chan struct{}, 4)}
	r.server = &http.Server{
		Handler: http.HandlerFunc(r.handle), ReadHeaderTimeout: 3 * time.Second, ReadTimeout: 8 * time.Second,
		WriteTimeout: 8 * time.Second, IdleTimeout: 2 * time.Second, MaxHeaderBytes: 8192,
	}
	r.server.SetKeepAlivesEnabled(false)
	go func() { _ = r.server.Serve(ln); _ = ln.Close() }()
	return r, nil
}
func (r *wbReceiver) stop() {
	r.mu.Lock()
	r.closed = true
	r.items = nil
	r.total = 0
	r.mu.Unlock()
	_ = r.server.Close()
}
func (r *wbReceiver) details() *wbReceiveInfo {
	r.mu.Lock()
	defer r.mu.Unlock()
	view := &wbReceiveInfo{Wake: r.allowWake, URL: "http://" + r.host + wbReceivePath, Token: r.token, Items: make([]wbInboxItem, 0, len(r.items))}
	for _, item := range r.items {
		item.SVG = ""
		view.Items = append(view.Items, item)
	}
	return view
}
func (r *wbReceiver) item(id string, drop bool) *wbInboxItem {
	r.mu.Lock()
	defer r.mu.Unlock()
	for i, item := range r.items {
		if item.ID != id {
			continue
		}
		if drop {
			r.total -= item.Size
			r.items = slices.Delete(r.items, i, i+1)
		}
		return &item
	}
	return nil
}

func (r *wbReceiver) handle(w http.ResponseWriter, req *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	reject := func(code int, msg string) { http.Error(w, msg, code) }
	// The normal native Agent client has no browser Origin or Fetch Metadata.
	// No CORS, no browser preflight, no domain aliases or DNS rebinding.
	peer, _, err := net.SplitHostPort(req.RemoteAddr)
	if err != nil || peer != "127.0.0.1" || req.Host != r.host || req.URL.Path != wbReceivePath || req.URL.RawPath != "" || req.URL.RawQuery != "" || req.URL.IsAbs() || req.RequestURI != wbReceivePath {
		reject(http.StatusNotFound, "Not found")
		return
	}
	if req.Method != "POST" {
		w.Header().Set("Allow", "POST")
		reject(http.StatusMethodNotAllowed, "Send one SVG with POST")
		return
	}
	if req.Header.Get("Origin") != "" || req.Header.Get("Sec-Fetch-Site") != "" || req.Header.Get("Sec-Fetch-Mode") != "" || req.Header.Get("Cookie") != "" {
		reject(http.StatusForbidden, "Use a local CLI, not a browser")
		return
	}
	auth := req.Header.Values("Authorization")
	if len(auth) != 1 || !strings.HasPrefix(auth[0], "Bearer ") || subtle.ConstantTimeCompare([]byte(auth[0][7:]), []byte(r.token)) != 1 {
		reject(http.StatusUnauthorized, "A current-run key is required")
		return
	}
	media, param, err := mime.ParseMediaType(req.Header.Get("Content-Type"))
	if err != nil || media != "image/svg+xml" || (param["charset"] != "" && !strings.EqualFold(param["charset"], "utf-8")) || req.Header.Get("Content-Encoding") != "" {
		reject(http.StatusUnsupportedMediaType, "Send UTF-8 image/svg+xml without compression")
		return
	}
	if req.ContentLength > wbLimit {
		reject(http.StatusRequestEntityTooLarge, "SVG limit: 4 MiB")
		return
	}
	select {
	case r.slots <- struct{}{}:
		defer func() { <-r.slots }()
	default:
		reject(http.StatusTooManyRequests, "Receiver is busy")
		return
	}
	r.mu.Lock()
	available := !r.closed && len(r.items) < wbInboxLimit && r.total < wbInboxBytes
	r.mu.Unlock()
	if !available {
		reject(http.StatusTooManyRequests, "Review queue is full or closed")
		return
	}
	body := http.MaxBytesReader(w, req.Body, wbLimit)
	defer body.Close()
	data, err := io.ReadAll(body)
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			reject(http.StatusRequestEntityTooLarge, "SVG limit: 4 MiB")
		} else {
			reject(http.StatusBadRequest, "Could not read body")
		}
		return
	}
	if wbCheckXML(data, false) != nil {
		reject(http.StatusUnprocessableEntity, "Expected a single UTF-8 SVG document")
		return
	}
	name := req.Header.Get("X-Sketch-Name")
	if decoded, e := url.PathUnescape(name); e == nil {
		name = decoded
	}
	if name == "" {
		name = "Agent-图稿"
	}
	item := wbInboxItem{ID: wbToken()[:24], Name: wbSafeName(name), Size: len(data), At: time.Now().UnixMilli(), SVG: string(data)}
	r.mu.Lock()
	if r.closed || len(r.items) >= wbInboxLimit || r.total+item.Size > wbInboxBytes {
		r.mu.Unlock()
		reject(http.StatusTooManyRequests, "Review queue is full or closed")
		return
	}
	r.items = append(r.items, item)
	r.total += item.Size
	var wake func()
	if r.allowWake && r.onWake != nil && time.Since(r.lastWake) >= 2*time.Second {
		r.lastWake = time.Now()
		wake = r.onWake
	}
	r.mu.Unlock()
	if wake != nil {
		go wake()
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusAccepted)
	_ = json.NewEncoder(w).Encode(map[string]string{"id": item.ID, "status": "pending_review"})
}

func (svc *SketchWorkbench) StartReceiver(ctx context.Context) (*wbReceiveInfo, error) {
	w, st, err := svc.caller(ctx)
	if err != nil {
		return nil, err
	}
	if !st.beginPrompt() {
		return nil, errors.New("另一个本机操作尚未结束。")
	}
	defer st.endPrompt()
	st.mu.Lock()
	existing := st.receiver
	st.mu.Unlock()
	if existing != nil {
		return existing.details(), nil
	}
	confirm, err := mygo.Dialog.Message(mygo.MessageOptions{
		Parent: w, Type: mygo.MessageQuestion, Title: "开启本轮本机接收",
		Message: "允许可信的本机 Agent 发 SVG 到你的待审列表？",
		Detail:  "只监听本机回环地址。临时凭据仅本轮有效；不会自动打开、保存或运行图稿，也不会在重启后自动开启。",
		Buttons: []string{"取消", "开启本轮接收"}, DefaultButton: 0, CancelButton: 0,
	})
	if err != nil || confirm.Button != 1 {
		return nil, err
	}
	if err = ctx.Err(); err != nil {
		return nil, err
	}
	r, err := wbStartReceiver()
	if err != nil {
		return nil, err
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	if st.closed {
		r.stop()
		return nil, errors.New("画板已关闭。")
	}
	r.mu.Lock()
	r.onWake = func() {
		r.mu.Lock()
		allowed := r.allowWake && !r.closed
		r.mu.Unlock()
		if !allowed {
			return
		}
		if w.IsMinimized() {
			w.Restore()
		}
		w.Show()
		w.Focus()
	}
	r.mu.Unlock()
	st.receiver = r
	return r.details(), nil
}
func (svc *SketchWorkbench) SetReceiverWake(ctx context.Context, on bool) (*wbReceiveInfo, error) {
	_, st, err := svc.caller(ctx)
	if err != nil {
		return nil, err
	}
	st.mu.Lock()
	r := st.receiver
	st.mu.Unlock()
	if r == nil {
		return nil, errors.New("先开启本轮接收。")
	}
	r.mu.Lock()
	if r.closed {
		r.mu.Unlock()
		return nil, errors.New("本轮接收已关闭。")
	}
	r.allowWake = on
	r.mu.Unlock()
	return r.details(), nil
}
func (svc *SketchWorkbench) ReceiveStatus(ctx context.Context) (*wbReceiveInfo, error) {
	_, st, err := svc.caller(ctx)
	if err != nil {
		return nil, err
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	if st.receiver == nil {
		return nil, nil
	}
	return st.receiver.details(), nil
}
func (svc *SketchWorkbench) StopReceiver(ctx context.Context) error {
	_, st, err := svc.caller(ctx)
	if err != nil {
		return err
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	if st.receiver != nil {
		st.receiver.stop()
		st.receiver = nil
	}
	return nil
}
func (svc *SketchWorkbench) ReadInbox(ctx context.Context, id string) (*wbInboxItem, error) {
	_, st, err := svc.caller(ctx)
	if err != nil {
		return nil, err
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	if st.receiver == nil {
		return nil, errors.New("本轮接收已经停止。")
	}
	if item := st.receiver.item(id, false); item != nil {
		return item, nil
	}
	return nil, errors.New("这份来稿已经处理。")
}
func (svc *SketchWorkbench) DismissInbox(ctx context.Context, id string) error {
	_, st, err := svc.caller(ctx)
	if err != nil {
		return err
	}
	st.mu.Lock()
	defer st.mu.Unlock()
	if st.receiver != nil {
		st.receiver.item(id, true)
	}
	return nil
}
