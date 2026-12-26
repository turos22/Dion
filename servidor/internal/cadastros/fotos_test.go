package cadastros

import (
	"bytes"
	"context"
	"errors"
	"testing"
)

func TestFotoSetorCiclo(t *testing.T) {
	r, pool, u := novoRepo(t)
	ctx := context.Background()
	s, err := r.CriarSetor(ctx, u, "Casa", "CASA", nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	if s.FotoVersao != nil {
		t.Fatalf("sem foto, versão deveria ser nil: %v", s.FotoVersao)
	}
	if _, err := r.ObterFotoSetor(ctx, u, s.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("esperava ErrNaoEncontrado, veio %v", err)
	}
	if err := r.GravarFotoSetor(ctx, u, s.ID, "image/png", []byte{1, 2}); err != nil {
		t.Fatal(err)
	}
	f, err := r.ObterFotoSetor(ctx, u, s.ID)
	if err != nil || f.Tipo != "image/png" || !bytes.Equal(f.Dados, []byte{1, 2}) {
		t.Fatalf("foto: %+v %v", f, err)
	}
	obtido, _ := r.ObterSetor(ctx, u, s.ID)
	if obtido.FotoVersao == nil || !obtido.FotoVersao.Equal(f.AlteradaEm) {
		t.Fatalf("versão: %v x %v", obtido.FotoVersao, f.AlteradaEm)
	}
	if err := r.GravarFotoSetor(ctx, u, s.ID, "image/jpeg", []byte{3}); err != nil {
		t.Fatal(err)
	}
	g, _ := r.ObterFotoSetor(ctx, u, s.ID)
	if g.Tipo != "image/jpeg" || !g.AlteradaEm.After(f.AlteradaEm) {
		t.Fatalf("troca: %+v", g)
	}
	l, _ := r.ListarSetores(ctx, u, false)
	if len(l) != 1 || l[0].FotoVersao == nil {
		t.Fatalf("lista sem versão: %+v", l)
	}
	if err := r.RemoverFotoSetor(ctx, u, s.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := r.ObterFotoSetor(ctx, u, s.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("depois de remover: %v", err)
	}
	if err := r.RemoverFotoSetor(ctx, u, s.ID); err != nil {
		t.Fatalf("remover de novo deve ser idempotente: %v", err)
	}
	_ = r.GravarFotoSetor(ctx, u, s.ID, "image/png", []byte{1})
	if _, err := pool.Exec(ctx, `DELETE FROM setores WHERE id = $1`, s.ID); err != nil {
		t.Fatal(err)
	}
	var n int
	_ = pool.QueryRow(ctx, `SELECT count(*) FROM setor_fotos`).Scan(&n)
	if n != 0 {
		t.Fatalf("foto não apagada em cascata: %d", n)
	}
}

func TestFotoSetorDeOutroUsuario(t *testing.T) {
	r, pool, u := novoRepo(t)
	ctx := context.Background()
	outro := novoUsuario(t, pool, "bia@exemplo.com")
	s, _ := r.CriarSetor(ctx, u, "Casa", "CASA", nil, nil)
	if err := r.GravarFotoSetor(ctx, outro, s.ID, "image/png", []byte{1}); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("gravar: %v", err)
	}
	_ = r.GravarFotoSetor(ctx, u, s.ID, "image/png", []byte{1})
	if _, err := r.ObterFotoSetor(ctx, outro, s.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("obter: %v", err)
	}
	if err := r.RemoverFotoSetor(ctx, outro, s.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("remover: %v", err)
	}
	if _, err := r.ObterFotoSetor(ctx, u, s.ID); err != nil {
		t.Fatalf("a foto do dono sumiu: %v", err)
	}
}
