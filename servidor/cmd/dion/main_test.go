package main

import (
	"bytes"
	"context"
	"testing"

	"github.com/turos22/Dion/servidor/internal/testebanco"
)

func TestComandoDesconhecido(t *testing.T) {
	var saida bytes.Buffer
	if c := executar([]string{"xyz"}, func(string) string { return "" }, &saida); c != 2 {
		t.Fatalf("código %d", c)
	}
	if saida.Len() == 0 {
		t.Fatal("uso não impresso")
	}
}

func TestContaCriarSemSMTP(t *testing.T) {
	pool := testebanco.Novo(t)
	url := testebanco.URL(t)
	env := map[string]string{"DION_BANCO_URL": url, "DION_URL_PUBLICA": "http://localhost:8080"}
	var saida bytes.Buffer
	c := executar([]string{"conta", "criar", "--nome", "Ana", "--email", "ana@exemplo.com"},
		func(k string) string { return env[k] }, &saida)
	if c == 0 {
		t.Fatalf("esperava código != 0; saída %q", saida.String())
	}
	var n int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM usuarios`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n != 0 {
		t.Fatalf("conta criada sem SMTP: %d", n)
	}
}
