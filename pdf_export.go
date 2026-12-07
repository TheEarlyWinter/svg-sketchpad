package main

import (
	"context"
	"errors"
	"math"
	"net/url"

	"github.com/egoist/mygo"
)

// SketchPDF can only print the requesting window's prepared local drawing, never a supplied URL or path.
type SketchPDF struct{}

func (SketchPDF) Print(ctx context.Context, width, height float64) ([]byte, error) {
	valid := func(v float64) bool { return v > 0 && v <= 150.01 && !math.IsNaN(v) && !math.IsInf(v, 0) }
	if !valid(width) || !valid(height) {
		return nil, errors.New("无效的 PDF 纸张尺寸")
	}
	win := mygo.CallerWindow(ctx)
	if win == nil {
		return nil, errors.New("无法取得当前画板")
	}
	page := win.Page()
	u, err := url.Parse(page.URL())
	if err != nil || u.User != nil || !((u.Scheme == "mygo" && u.Host == "localhost") || (u.Scheme == "http" && u.Host == "mygo.localhost")) || (u.Path != "/" && u.Path != "/index.html") {
		return nil, errors.New("此功能仅用于本地画板")
	}
	ready, err := page.EvalContext(ctx, "document.documentElement.classList.contains('sketch-printing-art') && !!document.getElementById('sketch-print-sheet')")
	if err != nil || ready != true {
		return nil, errors.New("未准备好要导出的图稿")
	}
	data, err := page.PrintToPDF(mygo.PDFOptions{PageSize: mygo.PageSize{Width: width, Height: height}, Margins: &mygo.Margins{}, Background: true})
	if err != nil {
		return nil, err
	}
	if len(data) < 5 || string(data[:5]) != "%PDF-" || len(data) > 24<<20 {
		return nil, errors.New("PDF 为空或过大，请分区导出")
	}
	return data, nil
}

func init() { mygo.Bind(SketchPDF{}) }
