package http

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestCorsOrigemPermitida(t *testing.T) {
	h := Montar(Dependencias{OrigensPermitidas: []string{"wails://localhost"}})
	r := httptest.NewRequest(http.MethodOptions, "/api/v1/hoje", nil)
	r.Header.Set("Origin", "wails://localhost")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 204 {
		t.Fatalf("status %d", w.Code)
	}
	esperado := map[string]string{
		"Access-Control-Allow-Origin":  "wails://localhost",
		"Vary":                         "Origin",
		"Access-Control-Allow-Headers": "Authorization, Content-Type, Idempotency-Key",
		"Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE",
		"Access-Control-Max-Age":       "600",
	}
	for k, v := range esperado {
		if w.Header().Get(k) != v {
			t.Errorf("%s = %q, esperado %q", k, w.Header().Get(k), v)
		}
	}
	if w.Header().Get("Access-Control-Allow-Credentials") != "" {
		t.Error("Allow-Credentials não deve existir")
	}
}

func TestCorsOrigemNegada(t *testing.T) {
	h := Montar(Dependencias{OrigensPermitidas: []string{"wails://localhost"}})
	r := httptest.NewRequest(http.MethodOptions, "/api/v1/hoje", nil)
	r.Header.Set("Origin", "https://mal.com")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 403 {
		t.Fatalf("OPTIONS status %d", w.Code)
	}
	r = httptest.NewRequest(http.MethodGet, "/api/v1/saude", nil)
	r.Header.Set("Origin", "https://mal.com")
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Fatal("origem negada recebeu cabeçalho CORS")
	}
}

func TestEstaticoFallback(t *testing.T) {
	dir := t.TempDir()
	os.MkdirAll(filepath.Join(dir, "assets"), 0o755)
	os.WriteFile(filepath.Join(dir, "index.html"), []byte("<html>dion</html>"), 0o644)
	os.WriteFile(filepath.Join(dir, "assets", "a.js"), []byte("x"), 0o644)
	h := Montar(Dependencias{WebDir: dir})
	get := func(p string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, p, nil))
		return w
	}
	w := get("/calendario")
	if w.Code != 200 || !strings.Contains(w.Body.String(), "dion") || w.Header().Get("Cache-Control") != "no-cache" {
		t.Fatalf("fallback: %d %q %q", w.Code, w.Body.String(), w.Header().Get("Cache-Control"))
	}
	w = get("/assets/a.js")
	if w.Code != 200 || w.Header().Get("Cache-Control") != "public, max-age=31536000, immutable" {
		t.Fatalf("asset: %d %q", w.Code, w.Header().Get("Cache-Control"))
	}
	w = get("/api/v1/auth/naoexiste")
	if w.Code != 404 || strings.Contains(w.Body.String(), "dion") {
		t.Fatalf("api: %d %q", w.Code, w.Body.String())
	}
	w = get("/../../etc/passwd")
	if strings.Contains(w.Body.String(), "root:") {
		t.Fatal("travessia de diretório")
	}
}
