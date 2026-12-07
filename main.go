package main

import (
	"embed"
	"log"

	"github.com/egoist/mygo"
)

//go:embed index.html
var frontend embed.FS

func main() {
	// Use a separate preview profile so testing does not modify released drafts.
	mygo.App.SetName("SVG-Sketchpad-v15-Preview")
	mygo.SetFrontend(frontend)
	mygo.App.WhenReady(func() {
		w := mygo.NewWindow(mygo.WindowOptions{
			Title: "矢量小画板", URL: "/", Width: 1200, Height: 790,
			MinWidth: 610, MinHeight: 530,
		})
		registerNativeWorkbench(w)
		w.Page().OnWillDownload(func(e *mygo.DownloadEvent) {})
	})
	if err := mygo.App.Run(); err != nil {
		log.Fatal(err)
	}
}
