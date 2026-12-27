package http

import (
	"net/http"
	"strings"

	"github.com/google/uuid"
)

type gravadorStatus struct {
	http.ResponseWriter
	status int
}

func (g *gravadorStatus) WriteHeader(s int) {
	if g.status == 0 {
		g.status = s
	}
	g.ResponseWriter.WriteHeader(s)
}

func (g *gravadorStatus) Write(b []byte) (int, error) {
	if g.status == 0 {
		g.status = http.StatusOK
	}
	return g.ResponseWriter.Write(b)
}

// cutucao avisa o reconciliador da agenda após uma escrita bem-sucedida em tarefas.
func cutucao(cutucar func(uuid.UUID), proximo http.Handler) http.Handler {
	if cutucar == nil {
		return proximo
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet || r.Method == http.MethodHead || strings.HasSuffix(r.URL.Path, "/sugerir-reflexao") ||
			(r.URL.Path != prefixoAPI+"/tarefas" && !strings.HasPrefix(r.URL.Path, prefixoAPI+"/tarefas/")) {
			proximo.ServeHTTP(w, r)
			return
		}
		g := &gravadorStatus{ResponseWriter: w}
		proximo.ServeHTTP(g, r)
		if u := UsuarioDe(r.Context()); g.status >= 200 && g.status < 300 && u != uuid.Nil {
			cutucar(u)
		}
	})
}
