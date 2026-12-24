package banco_test

import (
	"context"
	"testing"

	"github.com/turos22/Dion/servidor/internal/banco"
	"github.com/turos22/Dion/servidor/internal/testebanco"
)

func TestMigrarIdempotente(t *testing.T) {
	ctx := context.Background()
	pool := testebanco.Novo(t)

	if err := banco.Migrar(ctx, testebanco.URL(t)); err != nil {
		t.Fatalf("migrar de novo: %v", err)
	}

	var n int
	err := pool.QueryRow(ctx, `SELECT count(*) FROM goose_db_version WHERE version_id = 1 AND is_applied`).Scan(&n)
	if err != nil {
		t.Fatal(err)
	}
	if n != 1 {
		t.Fatalf("esperava 1 registro da versão 1, obteve %d", n)
	}
}
