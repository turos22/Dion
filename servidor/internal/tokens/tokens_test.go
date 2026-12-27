package tokens

import (
	"bytes"
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/testebanco"
)

func novoUsuario(t *testing.T, pool *pgxpool.Pool, email string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	if err := pool.QueryRow(context.Background(), `INSERT INTO usuarios (nome, email) VALUES ('U', $1) RETURNING id`, email).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func TestCriarAutenticarRevogar(t *testing.T) {
	pool := testebanco.Novo(t)
	ctx := context.Background()
	agora := time.Date(2026, 12, 27, 10, 0, 0, 0, time.UTC)
	r := NovoRepositorio(pool, func() time.Time { return agora })
	a := novoUsuario(t, pool, "ana@exemplo.com")
	b := novoUsuario(t, pool, "bia@exemplo.com")

	tk, segredo, err := r.Criar(ctx, a, "  James  ")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(segredo, Prefixo) || len(segredo) < len(Prefixo)+40 || tk.Nome != "James" {
		t.Fatalf("token: %+v %q", tk, segredo)
	}
	var hash []byte
	if err := pool.QueryRow(ctx, `SELECT hash FROM tokens_acesso WHERE id = $1`, tk.ID).Scan(&hash); err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(hash, []byte(segredo)) || len(hash) != 32 {
		t.Fatalf("o banco deve guardar só o SHA-256")
	}
	if _, _, err := r.Criar(ctx, a, " "); !errors.Is(err, ErrNomeInvalido) {
		t.Fatalf("nome vazio: %v", err)
	}

	u, id, err := r.Autenticar(ctx, segredo)
	if err != nil || u != a || id != tk.ID {
		t.Fatalf("autenticar: %v %v %v", u, id, err)
	}
	if _, _, err := r.Autenticar(ctx, segredo+"x"); !errors.Is(err, ErrInvalido) {
		t.Fatalf("token errado: %v", err)
	}
	l, err := r.Listar(ctx, a)
	if err != nil || len(l) != 1 || l[0].UltimoUsoEm == nil || !l[0].UltimoUsoEm.Equal(agora) {
		t.Fatalf("listar: %+v %v", l, err)
	}
	if l, _ := r.Listar(ctx, b); len(l) != 0 {
		t.Fatalf("isolamento: %+v", l)
	}
	if err := r.Revogar(ctx, b, tk.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("revogar alheio: %v", err)
	}
	if err := r.Revogar(ctx, a, tk.ID); err != nil {
		t.Fatal(err)
	}
	if _, _, err := r.Autenticar(ctx, segredo); !errors.Is(err, ErrInvalido) {
		t.Fatalf("revogado: %v", err)
	}
	if l, _ := r.Listar(ctx, a); len(l) != 0 {
		t.Fatalf("revogado não aparece: %+v", l)
	}
	if err := r.Revogar(ctx, a, tk.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("revogar de novo: %v", err)
	}
}
