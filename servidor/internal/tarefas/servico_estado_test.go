package tarefas

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/datas"
)

func filhoDe(t *testing.T, a ambiente, pai uuid.UUID, e EntradaTarefa) Tarefa {
	t.Helper()
	e.PaiID = &pai
	return a.criar(t, e)
}

func TestConcluirPaiComFilhosAbertos(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	pai := a.criar(t, EntradaTarefa{SetorID: &a.act})
	f1 := filhoDe(t, a, pai.ID, EntradaTarefa{Nome: "f1"})
	f2 := filhoDe(t, a, pai.ID, EntradaTarefa{Nome: "f2"})

	_, err := a.s.Concluir(ctx, a.u, pai.ID, false)
	var abertos ErrFilhosAbertos
	if !errors.As(err, &abertos) || abertos.Quantidade != 2 {
		t.Fatalf("esperava ErrFilhosAbertos{2}, veio %v", err)
	}
	o, _ := a.s.Obter(ctx, a.u, pai.ID)
	if o.Estado != EstadoAberta {
		t.Fatalf("pai mudou de estado: %s", o.Estado)
	}

	r, err := a.s.Concluir(ctx, a.u, pai.ID, true)
	if err != nil {
		t.Fatal(err)
	}
	if r.Estado != EstadoConcluida || r.ConcluidaEm == nil || r.Progresso != 100 {
		t.Fatalf("pai: %+v", r)
	}
	for _, id := range []uuid.UUID{f1.ID, f2.ID} {
		f, _ := a.s.Obter(ctx, a.u, id)
		if f.Estado != EstadoConcluida || f.ConcluidaEm == nil {
			t.Fatalf("filho %s: %s", f.Codigo, f.Estado)
		}
	}
}

func TestConcluirPreservaConcluidaEmECancelada(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	pai := a.criar(t, EntradaTarefa{SetorID: &a.act})
	f1 := filhoDe(t, a, pai.ID, EntradaTarefa{Nome: "f1"})
	f2 := filhoDe(t, a, pai.ID, EntradaTarefa{Nome: "f2"})
	filhoDe(t, a, pai.ID, EntradaTarefa{Nome: "f3"})
	c1, err := a.s.Concluir(ctx, a.u, f1.ID, false)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := a.s.Cancelar(ctx, a.u, f2.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := a.s.Concluir(ctx, a.u, pai.ID, false); !errors.As(err, new(ErrFilhosAbertos)) {
		t.Fatalf("esperava ErrFilhosAbertos, veio %v", err)
	}
	if _, err := a.s.Concluir(ctx, a.u, pai.ID, true); err != nil {
		t.Fatal(err)
	}
	r1, _ := a.s.Obter(ctx, a.u, f1.ID)
	r2, _ := a.s.Obter(ctx, a.u, f2.ID)
	if !r1.ConcluidaEm.Equal(*c1.ConcluidaEm) {
		t.Fatalf("concluida_em mudou: %v -> %v", c1.ConcluidaEm, r1.ConcluidaEm)
	}
	if r2.Estado != EstadoCancelada {
		t.Fatalf("cancelada virou %s", r2.Estado)
	}
}

func TestProgressoDoPaiNaLeitura(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	pai := a.criar(t, EntradaTarefa{SetorID: &a.act})
	filhoDe(t, a, pai.ID, EntradaTarefa{Nome: "A", Metas: []Meta{{Texto: "m1", Feita: true}, {Texto: "m2"}}})
	b := filhoDe(t, a, pai.ID, EntradaTarefa{Nome: "B"})
	if _, err := a.s.Concluir(ctx, a.u, b.ID, false); err != nil {
		t.Fatal(err)
	}
	o, err := a.s.Obter(ctx, a.u, pai.ID)
	if err != nil {
		t.Fatal(err)
	}
	if o.Progresso != 75 {
		t.Fatalf("progresso do pai: %d", o.Progresso)
	}
}

func TestCanceladaSaiDoProgresso(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	pai := a.criar(t, EntradaTarefa{SetorID: &a.act})
	b := filhoDe(t, a, pai.ID, EntradaTarefa{Nome: "B"})
	c := filhoDe(t, a, pai.ID, EntradaTarefa{Nome: "C"})
	if _, err := a.s.Concluir(ctx, a.u, b.ID, false); err != nil {
		t.Fatal(err)
	}
	if _, err := a.s.Cancelar(ctx, a.u, c.ID); err != nil {
		t.Fatal(err)
	}
	o, _ := a.s.Obter(ctx, a.u, pai.ID)
	if o.Progresso != 100 {
		t.Fatalf("progresso do pai: %d", o.Progresso)
	}
	cc, _ := a.s.Obter(ctx, a.u, c.ID)
	if cc.Estado != EstadoCancelada || cc.Progresso != 0 {
		t.Fatalf("cancelada: %s %d", cc.Estado, cc.Progresso)
	}
}

func recorrente(a ambiente, inicio datas.Data, r Regra) EntradaTarefa {
	r.Inicio = inicio
	return EntradaTarefa{SetorID: &a.act, Nome: "rec", Recorrencia: &r}
}

func TestMarcarOcorrencia(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	agora := time.Date(2026, 12, 24, 15, 0, 0, 0, saoPaulo)
	a.s.agora = func() time.Time { return agora }
	hoje := datas.Data{Ano: 2026, Mes: 12, Dia: 24}
	tf := a.criar(t, recorrente(a, hoje.Somar(-3), Regra{Frequencia: FrequenciaDiaria, Intervalo: 1}))

	for _, d := range []datas.Data{hoje.Somar(-3), hoje.Somar(-2)} {
		if err := a.s.MarcarOcorrencia(ctx, a.u, tf.ID, d, OcorrenciaFeita); err != nil {
			t.Fatal(err)
		}
	}
	o, _ := a.s.Obter(ctx, a.u, tf.ID)
	if o.Progresso != 50 {
		t.Fatalf("progresso: %d", o.Progresso)
	}

	if err := a.s.MarcarOcorrencia(ctx, a.u, tf.ID, hoje.Somar(-1), OcorrenciaPulada); err != nil {
		t.Fatal(err)
	}
	o, _ = a.s.Obter(ctx, a.u, tf.ID)
	if o.Progresso != 66 {
		t.Fatalf("com pulada: %d", o.Progresso)
	}

	if err := a.s.MarcarOcorrencia(ctx, a.u, tf.ID, hoje.Somar(-2), OcorrenciaPendente); err != nil {
		t.Fatal(err)
	}
	o, _ = a.s.Obter(ctx, a.u, tf.ID)
	if o.Progresso != 33 {
		t.Fatalf("após pendente: %d", o.Progresso)
	}
	if err := a.s.MarcarOcorrencia(ctx, a.u, tf.ID, hoje.Somar(-2), OcorrenciaPendente); err != nil {
		t.Fatalf("pendente repetido: %v", err)
	}
}

func TestMarcarOcorrenciaIsolaUsuario(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	hoje := datas.DeInstante(time.Now(), saoPaulo)
	tf := a.criar(t, recorrente(a, hoje, Regra{Frequencia: FrequenciaDiaria, Intervalo: 1}))
	var outro uuid.UUID
	if err := a.pool.QueryRow(ctx, `INSERT INTO usuarios (nome, email) VALUES ('V', 'v@exemplo.com') RETURNING id`).Scan(&outro); err != nil {
		t.Fatal(err)
	}
	if err := a.s.MarcarOcorrencia(ctx, outro, tf.ID, hoje, OcorrenciaFeita); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("esperava ErrNaoEncontrado, veio %v", err)
	}
	if _, err := a.s.Concluir(ctx, outro, tf.ID, true); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("concluir: %v", err)
	}
}

func TestMarcarOcorrenciaNaoRecorrente(t *testing.T) {
	a := novoAmbiente(t)
	tf := a.criar(t, EntradaTarefa{SetorID: &a.act})
	err := a.s.MarcarOcorrencia(context.Background(), a.u, tf.ID, datas.Data{Ano: 2026, Mes: 12, Dia: 24}, OcorrenciaFeita)
	if !errors.Is(err, ErrNaoRecorrente) {
		t.Fatalf("veio %v", err)
	}
}

func TestOcorrenciaInexistente(t *testing.T) {
	a := novoAmbiente(t)
	segunda := datas.Data{Ano: 2026, Mes: 12, Dia: 21}
	tf := a.criar(t, recorrente(a, segunda, Regra{Frequencia: FrequenciaSemanal, Intervalo: 1, DiasSemana: []time.Weekday{time.Monday}}))
	terca := datas.Data{Ano: 2026, Mes: 12, Dia: 22}
	err := a.s.MarcarOcorrencia(context.Background(), a.u, tf.ID, terca, OcorrenciaFeita)
	if !errors.Is(err, ErrOcorrenciaInexistente) {
		t.Fatalf("veio %v", err)
	}
}

func TestReabrir(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	pai := a.criar(t, EntradaTarefa{SetorID: &a.act})
	f := filhoDe(t, a, pai.ID, EntradaTarefa{Nome: "f"})
	if _, err := a.s.Concluir(ctx, a.u, pai.ID, true); err != nil {
		t.Fatal(err)
	}
	r, err := a.s.Reabrir(ctx, a.u, pai.ID)
	if err != nil {
		t.Fatal(err)
	}
	if r.Estado != EstadoAberta || r.ConcluidaEm != nil {
		t.Fatalf("reaberta: %s %v", r.Estado, r.ConcluidaEm)
	}
	fo, _ := a.s.Obter(ctx, a.u, f.ID)
	if fo.Estado != EstadoConcluida {
		t.Fatalf("filho deveria continuar concluído: %s", fo.Estado)
	}
	if _, err := a.s.Reabrir(ctx, a.u, uuid.New()); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("veio %v", err)
	}
}
