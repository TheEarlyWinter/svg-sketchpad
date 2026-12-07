package main

import (
	"bytes"
	"context"
	"errors"
	"github.com/egoist/mygo"
	"image/png"
	"net/url"
)

// SketchClipboard only writes a bounded PNG supplied by the trusted drawing page. It cannot read the clipboard.
type SketchClipboard struct{}

func (SketchClipboard) CopyPNG(ctx context.Context, data []byte) error {
	win := mygo.CallerWindow(ctx)
	if win == nil {
		return errors.New("无法取得画板窗口")
	}
	u, err := url.Parse(win.Page().URL())
	if err != nil || u.User != nil || !((u.Scheme == "mygo" && u.Host == "localhost") || (u.Scheme == "http" && u.Host == "mygo.localhost")) || (u.Path != "/" && u.Path != "/index.html") {
		return errors.New("此功能仅用于本地画板")
	}
	if len(data) == 0 || len(data) > 20<<20 {
		return errors.New("PNG 过大，请使用导出文件")
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || cfg.Width > 4096 || cfg.Height > 4096 {
		return errors.New("无效或过大的 PNG 尺寸")
	}
	return mygo.Clipboard.WriteImage(data)
}
func init() { mygo.Bind(SketchClipboard{}) }
