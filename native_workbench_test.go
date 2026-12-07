package main

import (
	"bytes"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

var svgA = []byte("<svg xmlns=\"http://www.w3.org/2000/svg\"><rect width=\"8\" height=\"8\"/></svg>")
var svgB = []byte("<svg xmlns=\"http://www.w3.org/2000/svg\"><rect width=\"9\" height=\"9\"/></svg>")
var svgC = []byte("<svg xmlns=\"http://www.w3.org/2000/svg\"><rect width=\"6\" height=\"6\"/></svg>")

func TestWorkbenchAtomicCheckpoint(t *testing.T) {
	dir := t.TempDir()
	choose := filepath.Join(dir, "当前选中的.svg")
	f, _, err := wbNewFile(choose)
	if err != nil {
		t.Fatal(err)
	}
	defer f.parent.Close()
	check := func() error {
		if !wbCheckDir(dir, f.parentInfo) {
			return wbChanged
		}
		return nil
	}
	stamp, err := wbWrite(f.parent, f.Name, f.stamp, svgA, check)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = wbWrite(f.parent, f.Name, wbStamp{}, svgC, check); err != wbChanged {
		t.Fatal("duplicate should reject", err)
	}
	if v, _ := os.ReadFile(choose); !bytes.Equal(v, svgA) {
		t.Fatal("no-clobber created file changed")
	}
	next, err := wbWrite(f.parent, f.Name, stamp, svgB, check)
	if err != nil {
		t.Fatal(err)
	}
	if v, _ := os.ReadFile(choose); !bytes.Equal(v, svgB) {
		t.Fatal("checked overwrite was not committed")
	}
	if err = os.WriteFile(choose, svgC, 0644); err != nil {
		t.Fatal(err)
	}
	if _, err = wbWrite(f.parent, f.Name, next, svgA, check); err != wbChanged {
		t.Fatal("external change failed to stop existing write", err)
	}
	if v, _ := os.ReadFile(choose); !bytes.Equal(v, svgC) {
		t.Fatal("externally saved data was overwritten")
	}
	if entries, err := os.ReadDir(dir); err != nil || len(entries) != 1 {
		t.Fatalf("stray temporary files: %v, %v", entries, err)
	}
}
func TestWorkbenchFolderNamesAndTypes(t *testing.T) {
	dir := t.TempDir()
	for _, s := range []string{"study.SVG", "样品.svg", "a.txt", "not-svg.svg.txt", ".ignored.svg", "empty.svg"} {
		contents := svgA
		if s == "empty.svg" {
			contents = nil
		}
		if err := os.WriteFile(filepath.Join(dir, s), contents, 0600); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.Mkdir(filepath.Join(dir, "nested.svg"), 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "nested.svg", "other.svg"), svgA, 0600); err != nil {
		t.Fatal(err)
	}
	h, i, err := wbRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer h.Close()
	f := &wbFolder{workbenchChoice: workbenchChoice{Path: dir, Token: "test"}, dir: h, info: i}
	v, err := wbList(f)
	if err != nil || len(v.Files) != 2 || v.Files[0].Name != "study.SVG" || v.Files[1].Name != "样品.svg" {
		t.Fatal(v, err)
	}
	for _, s := range []string{"..\\escape.svg", "stream.svg:fake", "NUL.svg", "ConIn$.svg", "Lpt².svg", "a\u202E.svg", "a.svg ", "/tmp.svg", "x.exe", "a \n.svg"} {
		if wbValidName(s) || !wbValidName(wbSafeName(s)) {
			t.Fatalf("unsafe name admitted or not cleaned: %q", s)
		}
	}
}
func TestWorkbenchSingleSVG(t *testing.T) {
	withDoctype := []byte("<!DOCTYPE svg PUBLIC \"-//W3C//DTD SVG 1.1//EN\" \"http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd\">" + string(svgA))
	if e := wbCheckXML(withDoctype, false); e != nil {
		t.Fatal(e)
	}
	if e := wbCheckXML(withDoctype, true); e == nil {
		t.Fatal("saved representation must be sanitized first")
	}
	for _, data := range [][]byte{nil, []byte("<html/>"), []byte("<svg>"), []byte("<svg/><svg/>"), []byte("<svg/> trailing"), []byte("<?xml-stylesheet href=\"local.css\"?><svg/>"), []byte("<!DOCTYPE svg [ ]><svg/>")} {
		if e := wbCheckXML(data, false); e == nil {
			t.Fatalf("should not accept %s", data)
		}
	}
}
func TestWorkbenchRestrictedLocalQueue(t *testing.T) {
	r, err := wbStartReceiver()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(r.stop)
	info := r.details()
	if !strings.HasPrefix(info.URL, "http://127.0.0.1:") || len(info.Token) != 64 || len(info.Items) != 0 {
		t.Fatal("unexpected receiver configuration")
	}
	c := &http.Client{Transport: &http.Transport{Proxy: nil}}
	request := func(m, key string, b []byte, edit func(*http.Request), want int) {
		t.Helper()
		req, e := http.NewRequest(m, info.URL, bytes.NewReader(b))
		if e != nil {
			t.Fatal(e)
		}
		req.Header.Set("Content-Type", "image/svg+xml; charset=utf-8")
		req.Header.Set("Authorization", "Bearer "+key)
		req.Header.Set("X-Sketch-Name", "instrument%20figure.svg")
		if edit != nil {
			edit(req)
		}
		v, e := c.Do(req)
		if e != nil {
			t.Fatal(e)
		}
		defer v.Body.Close()
		if v.StatusCode != want {
			content, _ := io.ReadAll(v.Body)
			t.Fatalf("%s %d, expected %d: %s", m, v.StatusCode, want, content)
		}
		if v.Header.Get("Access-Control-Allow-Origin") != "" {
			t.Fatal("No CORS response expected")
		}
	}
	request("GET", info.Token, nil, nil, http.StatusMethodNotAllowed)
	request("POST", "", svgA, nil, http.StatusUnauthorized)
	request("POST", info.Token, svgA, func(q *http.Request) { q.Header.Set("Origin", "http://localhost") }, http.StatusForbidden)
	request("POST", info.Token, svgA, func(q *http.Request) { q.Host = "localhost" }, http.StatusNotFound)
	request("POST", info.Token, []byte("<html/>"), nil, http.StatusUnprocessableEntity)
	request("POST", info.Token, make([]byte, wbLimit+1), nil, http.StatusRequestEntityTooLarge)
	for range wbInboxLimit {
		request("POST", info.Token, svgA, nil, http.StatusAccepted)
	}
	request("POST", info.Token, svgA, nil, http.StatusTooManyRequests)
	first := r.details().Items[0]
	if first.Name != "instrument figure.svg" || first.SVG != "" || r.item(first.ID, false).SVG != string(svgA) {
		t.Fatal("incorrect review metadata/body")
	}
	r.item(first.ID, true)
	if len(r.details().Items) != wbInboxLimit-1 {
		t.Fatal("dismiss failed")
	}
	r.stop()
	next, err := wbStartReceiver()
	if err != nil {
		t.Fatal(err)
	}
	defer next.stop()
	if next.token == info.Token || len(next.details().Items) != 0 {
		t.Fatal("restart credential or queue reused")
	}
}

func TestWorkbenchLargeLocalFileBudget(t *testing.T) {
	dir := t.TempDir()
	h, _, err := wbRoot(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer h.Close()
	const name = "long-figure.svg"
	data := append([]byte("<svg xmlns=\"http://www.w3.org/2000/svg\"><!--"), bytes.Repeat([]byte("x"), wbLimit)...)
	data = append(data, []byte("--><rect width=\"8\" height=\"8\"/></svg>")...)
	if err := wbCheckXML(data, true); err != nil {
		t.Fatal(err)
	}
	if _, err := wbWrite(h, name, wbStamp{}, data, func() error { return nil }); err != nil {
		t.Fatal(err)
	}
	if _, got, err := wbRead(h, name); err != nil || !bytes.Equal(got, data) {
		t.Fatal("large local file changed or was refused", err)
	}
	f, err := os.Create(filepath.Join(dir, "oversize.svg"))
	if err != nil {
		t.Fatal(err)
	}
	if err := f.Truncate(wbFileLimit + 1); err != nil {
		_ = f.Close()
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
	if _, _, err := wbRead(h, "oversize.svg"); err == nil {
		t.Fatal("oversized file should be refused")
	}
}
