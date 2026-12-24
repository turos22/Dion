package main

import (
	"path/filepath"
	"testing"
)

func TestConfigURL(t *testing.T) {
	dir := t.TempDir()
	c := &ConfigServico{caminho: filepath.Join(dir, "dion", "desktop.json")}
	if u := c.URLServidor(); u != "" {
		t.Fatalf("ausente: %q", u)
	}
	if err := c.GravarURLServidor("http://exemplo.com"); err == nil {
		t.Fatal("http não-localhost deveria falhar")
	}
	for _, u := range []string{"https://dion.exemplo.com", "http://localhost:8080"} {
		if err := c.GravarURLServidor(u); err != nil {
			t.Fatalf("%s: %v", u, err)
		}
		if got := c.URLServidor(); got != u {
			t.Fatalf("lido %q, quer %q", got, u)
		}
	}
	if err := c.GravarURLServidor("http://localhost.mal.com"); err == nil {
		t.Fatal("host falso deveria falhar")
	}
}
