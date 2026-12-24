package cadastros

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/testebanco"
)

func novoRepo(t *testing.T) (*Repositorio, *pgxpool.Pool, uuid.UUID) {
	t.Helper()
	pool := testebanco.Novo(t)
	return NovoRepositorio(pool), pool, novoUsuario(t, pool, "ana@exemplo.com")
}

func novoUsuario(t *testing.T, pool *pgxpool.Pool, email string) uuid.UUID {
	t.Helper()
	var id uuid.UUID
	err := pool.QueryRow(context.Background(), `INSERT INTO usuarios (nome, email) VALUES ('U', $1) RETURNING id`, email).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	return id
}

func TestPrefixoNormalizado(t *testing.T) {
	r, _, u := novoRepo(t)
	s, err := r.CriarSetor(context.Background(), u, "Activit", "act", nil)
	if err != nil {
		t.Fatal(err)
	}
	if s.Prefixo != "ACT" {
		t.Fatalf("esperava ACT, veio %q", s.Prefixo)
	}
}

func TestPrefixoInvalido(t *testing.T) {
	r, _, u := novoRepo(t)
	for _, p := range []string{"A", "ACTIVIT", "A1"} {
		if _, err := r.CriarSetor(context.Background(), u, "X", p, nil); !errors.Is(err, ErrPrefixoInvalido) {
			t.Errorf("prefixo %q: esperava ErrPrefixoInvalido, veio %v", p, err)
		}
	}
}

func TestPrefixoDuplicado(t *testing.T) {
	r, _, u := novoRepo(t)
	ctx := context.Background()
	if _, err := r.CriarSetor(ctx, u, "A", "ACT", nil); err != nil {
		t.Fatal(err)
	}
	if _, err := r.CriarSetor(ctx, u, "B", "act", nil); !errors.Is(err, ErrDuplicado) {
		t.Fatalf("esperava ErrDuplicado, veio %v", err)
	}
	b, err := r.CriarSetor(ctx, u, "B", "BBB", nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.EditarSetor(ctx, u, b.ID, "B", "ACT", nil); !errors.Is(err, ErrDuplicado) {
		t.Fatalf("editar: esperava ErrDuplicado, veio %v", err)
	}
}

func TestSetorDeOutroUsuario(t *testing.T) {
	r, pool, a := novoRepo(t)
	b := novoUsuario(t, pool, "bia@exemplo.com")
	ctx := context.Background()
	s, err := r.CriarSetor(ctx, a, "A", "ACT", nil)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.ObterSetor(ctx, b, s.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("obter: %v", err)
	}
	if _, err := r.EditarSetor(ctx, b, s.ID, "X", "XXX", nil); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("editar: %v", err)
	}
	if err := r.ArquivarSetor(ctx, b, s.ID, true); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("arquivar: %v", err)
	}
	c, err := r.CriarCategoria(ctx, a, "Reunião", nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := r.ExcluirCategoria(ctx, b, c.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("excluir categoria: %v", err)
	}
	o, err := r.CriarOrigem(ctx, a, "Slack")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.EditarOrigem(ctx, b, o.ID, "X"); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("editar origem: %v", err)
	}
}

func TestArquivadoForaDaLista(t *testing.T) {
	r, _, u := novoRepo(t)
	ctx := context.Background()
	s, err := r.CriarSetor(ctx, u, "A", "ACT", nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := r.ArquivarSetor(ctx, u, s.ID, true); err != nil {
		t.Fatal(err)
	}
	l, err := r.ListarSetores(ctx, u, false)
	if err != nil || len(l) != 0 {
		t.Fatalf("sem arquivados: %v %v", l, err)
	}
	l, err = r.ListarSetores(ctx, u, true)
	if err != nil || len(l) != 1 || !l[0].Arquivado {
		t.Fatalf("com arquivados: %v %v", l, err)
	}
}

func TestOrigemNomeUnicoSemCaixa(t *testing.T) {
	r, _, u := novoRepo(t)
	ctx := context.Background()
	if _, err := r.CriarOrigem(ctx, u, "Slack"); err != nil {
		t.Fatal(err)
	}
	if _, err := r.CriarOrigem(ctx, u, "slack"); !errors.Is(err, ErrDuplicado) {
		t.Fatalf("esperava ErrDuplicado, veio %v", err)
	}
}

func TestCategoriaCicloCompleto(t *testing.T) {
	r, _, u := novoRepo(t)
	ctx := context.Background()
	cor := "#fff"
	c, err := r.CriarCategoria(ctx, u, "Reunião", &cor)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := r.CriarCategoria(ctx, u, "reunião", nil); !errors.Is(err, ErrDuplicado) {
		t.Fatalf("esperava ErrDuplicado, veio %v", err)
	}
	e, err := r.EditarCategoria(ctx, u, c.ID, "Call", nil)
	if err != nil || e.Nome != "Call" || e.Cor != nil {
		t.Fatalf("editar: %+v %v", e, err)
	}
	if err := r.ExcluirCategoria(ctx, u, c.ID); err != nil {
		t.Fatal(err)
	}
	l, err := r.ListarCategorias(ctx, u)
	if err != nil || len(l) != 0 {
		t.Fatalf("listar: %v %v", l, err)
	}
	if err := r.ExcluirCategoria(ctx, u, c.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("excluir de novo: %v", err)
	}
}

func TestOrigemCicloCompleto(t *testing.T) {
	r, _, u := novoRepo(t)
	ctx := context.Background()
	o, err := r.CriarOrigem(ctx, u, "Slack")
	if err != nil {
		t.Fatal(err)
	}
	e, err := r.EditarOrigem(ctx, u, o.ID, "Email")
	if err != nil || e.Nome != "Email" {
		t.Fatalf("editar: %+v %v", e, err)
	}
	l, err := r.ListarOrigens(ctx, u)
	if err != nil || len(l) != 1 {
		t.Fatalf("listar: %v %v", l, err)
	}
	if err := r.ExcluirOrigem(ctx, u, o.ID); err != nil {
		t.Fatal(err)
	}
}

func TestListarSetoresPorOrdemDeCriacao(t *testing.T) {
	r, _, u := novoRepo(t)
	ctx := context.Background()
	for _, c := range [][2]string{{"Zeta", "ZET"}, {"Alfa", "ALF"}} {
		if _, err := r.CriarSetor(ctx, u, c[0], c[1], nil); err != nil {
			t.Fatal(err)
		}
	}
	l, err := r.ListarSetores(ctx, u, true)
	if err != nil || len(l) != 2 || l[0].Nome != "Zeta" || l[1].Nome != "Alfa" {
		t.Fatalf("ordem: %v %v", l, err)
	}
}
