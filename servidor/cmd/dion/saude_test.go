package main

import (
	"bytes"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func portaDe(t *testing.T, url string) string {
	t.Helper()
	_, porta, err := net.SplitHostPort(strings.TrimPrefix(url, "http://"))
	if err != nil {
		t.Fatal(err)
	}
	return ":" + porta
}

func TestSaudeOk(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/saude" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Write([]byte(`{"status":"ok"}`))
	}))
	defer srv.Close()
	env := map[string]string{"DION_ENDERECO": portaDe(t, srv.URL)}
	var saida bytes.Buffer
	if c := executar([]string{"saude"}, func(k string) string { return env[k] }, &saida); c != 0 {
		t.Fatalf("código %d; saída %q", c, saida.String())
	}
}

func TestSaudeCorpoErrado(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte(`{"status":"falha"}`))
	}))
	defer srv.Close()
	env := map[string]string{"DION_ENDERECO": portaDe(t, srv.URL)}
	if c := executar([]string{"saude"}, func(k string) string { return env[k] }, &bytes.Buffer{}); c != 1 {
		t.Fatalf("código %d", c)
	}
}

func TestSaudeStatusNao200(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, `{"status":"ok"}`, 500)
	}))
	defer srv.Close()
	env := map[string]string{"DION_ENDERECO": portaDe(t, srv.URL)}
	if c := executar([]string{"saude"}, func(k string) string { return env[k] }, &bytes.Buffer{}); c != 1 {
		t.Fatalf("código %d", c)
	}
}

func TestSaudePortaFechada(t *testing.T) {
	srv := httptest.NewServer(http.NotFoundHandler())
	porta := portaDe(t, srv.URL)
	srv.Close()
	env := map[string]string{"DION_ENDERECO": porta}
	if c := executar([]string{"saude"}, func(k string) string { return env[k] }, &bytes.Buffer{}); c != 1 {
		t.Fatalf("código %d", c)
	}
}
