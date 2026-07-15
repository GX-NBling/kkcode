package main

import (
	"context"
	"embed"

	"github.com/wailsapp/wails/v2"
	"github.com/wailsapp/wails/v2/pkg/options"
	"github.com/wailsapp/wails/v2/pkg/options/assetserver"
	"github.com/wailsapp/wails/v2/pkg/options/windows"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	fileService := NewFileService()

	err := wails.Run(&options.App{
		Title:     "KKCode",
		Width:     1280,
		Height:    800,
		MinWidth:  720,
		MinHeight: 480,
		Frameless: true,
		AssetServer: &assetserver.Options{
			Assets: assets,
		},
		OnStartup: func(ctx context.Context) {
			fileService.SetContext(ctx)
		},
		Bind: []interface{}{
			fileService,
		},
		// Intercept window close (Alt+F4, taskbar close) to check unsaved changes.
		// Frontend listens for "app:before-close" event, checks dirty tabs,
		// and calls FileService.QuitApp() if safe. QuitApp sets the quitting
		// flag so this callback returns false (allow close) on the next call.
		OnBeforeClose: func(ctx context.Context) (prevent bool) {
			if fileService.IsQuitting() {
				return false // allow close — frontend already decided
			}
			runtime.EventsEmit(ctx, "app:before-close")
			return true // block until frontend calls QuitApp
		},
		Windows: &windows.Options{
			WebviewIsTransparent: false,
			WindowIsTranslucent:  false,
		},
	})
	if err != nil {
		panic(err)
	}
}
