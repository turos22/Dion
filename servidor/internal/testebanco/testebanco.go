package testebanco

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"net/url"
	"os"
	"sync"
	"testing"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/banco"
)

var urls sync.Map

func Novo(t *testing.T) *pgxpool.Pool {
	t.Helper()
	admin := os.Getenv("DION_TESTE_BANCO_URL")
	if admin == "" {
		t.Fatal("rode scripts/banco-teste.sh e exporte DION_TESTE_BANCO_URL")
	}
	ctx := context.Background()

	b := make([]byte, 4)
	if _, err := rand.Read(b); err != nil {
		t.Fatal(err)
	}
	nome := "dion_t_" + hex.EncodeToString(b)

	conn, err := pgx.Connect(ctx, admin)
	if err != nil {
		t.Fatalf("conectar como admin: %v", err)
	}
	defer conn.Close(ctx)
	if _, err := conn.Exec(ctx, "CREATE DATABASE "+nome); err != nil {
		t.Fatalf("criar banco: %v", err)
	}

	u, err := url.Parse(admin)
	if err != nil {
		t.Fatal(err)
	}
	u.Path = "/" + nome
	urlTeste := u.String()

	if err := banco.Migrar(ctx, urlTeste); err != nil {
		dropar(admin, nome)
		t.Fatalf("migrar: %v", err)
	}
	pool, err := banco.Abrir(ctx, urlTeste)
	if err != nil {
		dropar(admin, nome)
		t.Fatalf("abrir: %v", err)
	}
	urls.Store(t, urlTeste)
	t.Cleanup(func() {
		pool.Close()
		urls.Delete(t)
		dropar(admin, nome)
	})
	return pool
}

func URL(t *testing.T) string {
	t.Helper()
	v, ok := urls.Load(t)
	if !ok {
		t.Fatal("testebanco.Novo não foi chamado neste teste")
	}
	return v.(string)
}

func dropar(admin, nome string) {
	ctx := context.Background()
	conn, err := pgx.Connect(ctx, admin)
	if err != nil {
		return
	}
	defer conn.Close(ctx)
	_, _ = conn.Exec(ctx, "DROP DATABASE IF EXISTS "+nome+" WITH (FORCE)")
}
