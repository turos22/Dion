package main

import (
	"embed"
	"log"

	"github.com/wailsapp/wails/v3/pkg/application"
)

//go:embed all:frontend/dist
var assets embed.FS

func main() {
	config, err := NovoConfigServico()
	if err != nil {
		log.Fatal(err)
	}
	app := application.New(application.Options{
		Name: "Dion",
		Services: []application.Service{
			application.NewService(NovaSessaoServico()),
			application.NewService(config),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
	})
	app.Window.NewWithOptions(application.WebviewWindowOptions{
		Title:     "Dion",
		Width:     1200,
		Height:    800,
		MinWidth:  380,
		MinHeight: 600,
		URL:       "/",
	})
	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
