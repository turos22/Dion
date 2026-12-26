package rotinas

import (
	"context"
	"errors"
	"strings"
	"testing"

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

func agua() Entrada {
	return Entrada{Nome: "Beba água", Icone: "cup-water", Frase: "Um copo agora", DiasSemana: []int{6, 0, 1, 2, 3, 4, 5, 1}, Horarios: []string{"14:00", "08:00"}}
}

func TestRotinaCiclo(t *testing.T) {
	pool := testebanco.Novo(t)
	r := NovoRepositorio(pool)
	ctx := context.Background()
	u := novoUsuario(t, pool, "ana@exemplo.com")
	hoje := d("2026-12-26")

	criada, err := r.Criar(ctx, u, agua())
	if err != nil {
		t.Fatal(err)
	}
	if strings.Join(criada.Horarios, ",") != "08:00,14:00" || len(criada.DiasSemana) != 7 || criada.DiasSemana[0] != 0 || !criada.Ativa {
		t.Fatalf("normalização: %+v", criada)
	}
	segunda, _ := r.Criar(ctx, u, Entrada{Nome: "Ler", Icone: "book-open-variant", DiasSemana: []int{1}})
	if segunda.Ordem <= criada.Ordem {
		t.Fatalf("ordem: %d %d", criada.Ordem, segunda.Ordem)
	}

	for i := 0; i < 2; i++ {
		if err := r.Marcar(ctx, u, criada.ID, d("2026-12-25")); err != nil {
			t.Fatal(err)
		}
	}
	_ = r.Marcar(ctx, u, criada.ID, hoje)
	l, err := r.Listar(ctx, u, hoje)
	if err != nil || len(l) != 2 {
		t.Fatalf("listar: %v %v", l, err)
	}
	if l[0].ID != criada.ID || l[0].Sequencia != 2 || !l[0].FeitaHoje || !l[0].PrevistaHoje {
		t.Fatalf("água: %+v", l[0])
	}
	if l[1].PrevistaHoje || l[1].FeitaHoje {
		t.Fatalf("ler não é sábado: %+v", l[1])
	}
	for i := 0; i < 2; i++ {
		if err := r.Desmarcar(ctx, u, criada.ID, hoje); err != nil {
			t.Fatal(err)
		}
	}
	l, _ = r.Listar(ctx, u, hoje)
	if l[0].FeitaHoje || l[0].Sequencia != 1 {
		t.Fatalf("depois de desmarcar: %+v", l[0])
	}

	e := agua()
	e.Nome = "Água"
	e.Ativa = false
	cor := "#2563EB"
	e.Cor = &cor
	ed, err := r.Editar(ctx, u, criada.ID, e)
	if err != nil || ed.Nome != "Água" || ed.Ativa || ed.Cor == nil || !ed.AlteradaEm.After(criada.AlteradaEm) {
		t.Fatalf("editar: %+v %v", ed, err)
	}

	if err := r.Excluir(ctx, u, criada.ID); err != nil {
		t.Fatal(err)
	}
	var n int
	_ = pool.QueryRow(ctx, `SELECT count(*) FROM rotina_marcas`).Scan(&n)
	if n != 0 {
		t.Fatalf("marcas sobraram: %d", n)
	}
	if err := r.Excluir(ctx, u, criada.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("excluir de novo: %v", err)
	}
}

func TestRotinaValidacao(t *testing.T) {
	pool := testebanco.Novo(t)
	r := NovoRepositorio(pool)
	u := novoUsuario(t, pool, "ana@exemplo.com")
	ruins := map[string]func(*Entrada){
		"nome vazio":    func(e *Entrada) { e.Nome = "  " },
		"nome longo":    func(e *Entrada) { e.Nome = strings.Repeat("a", 81) },
		"ícone vazio":   func(e *Entrada) { e.Icone = "" },
		"frase longa":   func(e *Entrada) { e.Frase = strings.Repeat("a", 141) },
		"sem dias":      func(e *Entrada) { e.DiasSemana = nil },
		"dia 7":         func(e *Entrada) { e.DiasSemana = []int{7} },
		"hora inválida": func(e *Entrada) { e.Horarios = []string{"24:00"} },
		"sete horários": func(e *Entrada) { e.Horarios = []string{"01:00", "02:00", "03:00", "04:00", "05:00", "06:00", "07:00"} },
		"cor sem #":     func(e *Entrada) { c := "123456"; e.Cor = &c },
	}
	for nome, f := range ruins {
		e := agua()
		f(&e)
		if _, err := r.Criar(context.Background(), u, e); !errors.Is(err, ErrValidacao) {
			t.Errorf("%s: esperava ErrValidacao, veio %v", nome, err)
		}
	}
}

func TestRotinaDeOutroUsuario(t *testing.T) {
	pool := testebanco.Novo(t)
	r := NovoRepositorio(pool)
	ctx := context.Background()
	u := novoUsuario(t, pool, "ana@exemplo.com")
	outro := novoUsuario(t, pool, "bia@exemplo.com")
	x, _ := r.Criar(ctx, u, agua())
	if _, err := r.Editar(ctx, outro, x.ID, agua()); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("editar: %v", err)
	}
	if err := r.Marcar(ctx, outro, x.ID, d("2026-12-26")); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("marcar: %v", err)
	}
	if err := r.Desmarcar(ctx, outro, x.ID, d("2026-12-26")); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("desmarcar: %v", err)
	}
	if err := r.Excluir(ctx, outro, x.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("excluir: %v", err)
	}
	if l, _ := r.Listar(ctx, outro, d("2026-12-26")); len(l) != 0 {
		t.Fatalf("lista do outro: %v", l)
	}
}
