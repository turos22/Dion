package http

import (
	"net/http"
	"os"
	"path"
	"path/filepath"
	"strings"
)

func ehAPI(caminho string) bool {
	return caminho == "/api" || strings.HasPrefix(caminho, "/api/")
}

// estatico serve WebDir com fallback de SPA para index.html; http.Dir não sai do diretório.
func estatico(webDir string, api http.Handler) http.Handler {
	arquivos := http.FileServer(http.Dir(webDir))
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if ehAPI(r.URL.Path) {
			api.ServeHTTP(w, r)
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			http.Error(w, "método não permitido", http.StatusMethodNotAllowed)
			return
		}
		limpo := path.Clean("/" + r.URL.Path)
		info, err := os.Stat(filepath.Join(webDir, filepath.FromSlash(limpo)))
		if err != nil || info.IsDir() {
			limpo = "/"
		}
		switch {
		case limpo == "/" || limpo == "/index.html":
			w.Header().Set("Cache-Control", "no-cache")
		case strings.HasPrefix(limpo, "/assets/"):
			w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
		}
		r2 := r.Clone(r.Context())
		r2.URL.Path = limpo
		arquivos.ServeHTTP(w, r2)
	})
}
