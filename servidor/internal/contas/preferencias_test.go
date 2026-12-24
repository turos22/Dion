package contas

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/datas"
	"github.com/turos22/Dion/servidor/internal/testebanco"
)

func novoUsuario(t *testing.T) (context.Context, uuid.UUID, func(p Preferencias) error, func() (Preferencias, error)) {
	t.Helper()
	pool := testebanco.Novo(t)
	ctx := context.Background()
	var id uuid.UUID
	err := pool.QueryRow(ctx, `INSERT INTO usuarios (nome, email) VALUES ('Ana', 'ana@exemplo.com') RETURNING id`).Scan(&id)
	if err != nil {
		t.Fatal(err)
	}
	salvar := func(p Preferencias) error { return SalvarPreferencias(ctx, pool, id, p) }
	obter := func() (Preferencias, error) { return ObterPreferencias(ctx, pool, id) }
	return ctx, id, salvar, obter
}

func TestPreferenciasPadrao(t *testing.T) {
	_, _, _, obter := novoUsuario(t)
	p, err := obter()
	if err != nil {
		t.Fatal(err)
	}
	esperado := Preferencias{Fuso: "America/Sao_Paulo", ResumoAtivo: true, ResumoHorario: datas.HoraDoDia{Hora: 7, Minuto: 0}, Tema: "sistema"}
	if p != esperado {
		t.Fatalf("esperava %+v, veio %+v", esperado, p)
	}
}

func TestPreferenciasSalvaELe(t *testing.T) {
	_, _, salvar, obter := novoUsuario(t)
	nova := Preferencias{Fuso: "America/Manaus", ResumoAtivo: false, ResumoHorario: datas.HoraDoDia{Hora: 18, Minuto: 45}, Tema: "escuro"}
	if err := salvar(nova); err != nil {
		t.Fatal(err)
	}
	p, err := obter()
	if err != nil || p != nova {
		t.Fatalf("esperava %+v, veio %+v err=%v", nova, p, err)
	}
}

func TestPreferenciaFusoInvalido(t *testing.T) {
	_, _, salvar, _ := novoUsuario(t)
	err := salvar(Preferencias{Fuso: "Marte/Olympus", Tema: "sistema"})
	if !errors.Is(err, ErrPreferenciaInvalida) {
		t.Fatalf("esperava ErrPreferenciaInvalida, veio %v", err)
	}
	err = salvar(Preferencias{Fuso: "America/Sao_Paulo", Tema: "roxo"})
	if !errors.Is(err, ErrPreferenciaInvalida) {
		t.Fatalf("tema inválido: esperava ErrPreferenciaInvalida, veio %v", err)
	}
}

func TestPreferenciasUsuarioInexistente(t *testing.T) {
	pool := testebanco.Novo(t)
	_, err := ObterPreferencias(context.Background(), pool, uuid.New())
	if !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("esperava ErrNaoEncontrado, veio %v", err)
	}
}

func TestPreferenciaFusoLocalRejeitado(t *testing.T) {
	_, _, salvar, _ := novoUsuario(t)
	for _, fuso := range []string{"Local", ""} {
		err := salvar(Preferencias{Fuso: fuso, Tema: "sistema"})
		if !errors.Is(err, ErrPreferenciaInvalida) {
			t.Fatalf("fuso %q: esperava ErrPreferenciaInvalida, veio %v", fuso, err)
		}
	}
	if err := salvar(Preferencias{Fuso: "UTC", Tema: "sistema"}); err != nil {
		t.Fatalf("UTC deve ser aceito: %v", err)
	}
}

func TestFusoDoUsuario(t *testing.T) {
	pool := testebanco.Novo(t)
	ctx := context.Background()
	var id uuid.UUID
	if err := pool.QueryRow(ctx, `INSERT INTO usuarios (nome, email) VALUES ('Ana', 'ana@exemplo.com') RETURNING id`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	loc, err := Fuso(ctx, pool, id)
	if err != nil || loc.String() != "America/Sao_Paulo" {
		t.Fatalf("esperava America/Sao_Paulo, veio %v err=%v", loc, err)
	}
	if _, err := Fuso(ctx, pool, uuid.New()); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("esperava ErrNaoEncontrado, veio %v", err)
	}
}
