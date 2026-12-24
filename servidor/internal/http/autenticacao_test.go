package http

import (
	nethttp "net/http"
	"strings"
	"testing"
)

func TestSemTokenNaoContornaAutenticacao(t *testing.T) {
	c := novoCenario(t)
	casos := []struct{ metodo, caminho string }{
		{"POST", "/api/v1/auth/senha/trocar/"},
		{"POST", "/api/v1/auth/../senha/trocar"},
		{"GET", "//api/v1/eu"},
		{"GET", "/api/v1/auth/%2e%2e/eu"},
	}
	for _, cs := range casos {
		req, err := nethttp.NewRequest(cs.metodo, c.srv.URL, strings.NewReader(`{"atual":"a","nova":"b"}`))
		if err != nil {
			t.Fatal(err)
		}
		req.URL.Opaque = cs.caminho
		req.Header.Set("Content-Type", "application/json")
		resp, err := nethttp.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode >= 200 && resp.StatusCode <= 299 {
			t.Fatalf("%s %s sem token devolveu %d", cs.metodo, cs.caminho, resp.StatusCode)
		}
	}
}
