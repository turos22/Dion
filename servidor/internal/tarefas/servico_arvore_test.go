package tarefas

import (
	"context"
	"errors"
	"fmt"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/datas"
	"github.com/turos22/Dion/servidor/internal/testebanco"
)

type ambiente struct {
	s       *Servico
	pool    *pgxpool.Pool
	setores *cadastros.Repositorio
	u       uuid.UUID
	act     uuid.UUID
	fac     uuid.UUID
}

func novoAmbiente(t *testing.T) ambiente {
	t.Helper()
	pool := testebanco.Novo(t)
	ctx := context.Background()
	var u uuid.UUID
	if err := pool.QueryRow(ctx, `INSERT INTO usuarios (nome, email) VALUES ('U', 'u@exemplo.com') RETURNING id`).Scan(&u); err != nil {
		t.Fatal(err)
	}
	setores := cadastros.NovoRepositorio(pool)
	act, err := setores.CriarSetor(ctx, u, "Activit", "ACT", nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	fac, err := setores.CriarSetor(ctx, u, "Faculdade", "FAC", nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	return ambiente{NovoServico(pool, setores, time.Now), pool, setores, u, act.ID, fac.ID}
}

func (a ambiente) criar(t *testing.T, e EntradaTarefa) Tarefa {
	t.Helper()
	if e.Nome == "" {
		e.Nome = "tarefa"
	}
	tf, err := a.s.Criar(context.Background(), a.u, e)
	if err != nil {
		t.Fatal(err)
	}
	return tf
}

func TestCodigoSequencialPorSetor(t *testing.T) {
	a := novoAmbiente(t)
	t1 := a.criar(t, EntradaTarefa{SetorID: &a.act})
	t2 := a.criar(t, EntradaTarefa{SetorID: &a.act})
	t3 := a.criar(t, EntradaTarefa{SetorID: &a.fac})
	if t1.Codigo != "ACT-1" || t2.Codigo != "ACT-2" || t3.Codigo != "FAC-1" {
		t.Fatalf("códigos: %s %s %s", t1.Codigo, t2.Codigo, t3.Codigo)
	}
	if t1.Prioridade != "media" || t1.Estado != EstadoAberta {
		t.Fatalf("padrões: %q %q", t1.Prioridade, t1.Estado)
	}
}

func TestCodigoImutavelAoEditarPrefixo(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	t1 := a.criar(t, EntradaTarefa{SetorID: &a.act})
	if _, err := a.setores.EditarSetor(ctx, a.u, a.act, "Activit", "ACX", nil, nil); err != nil {
		t.Fatal(err)
	}
	t2 := a.criar(t, EntradaTarefa{SetorID: &a.act})
	o, err := a.s.Obter(ctx, a.u, t1.ID)
	if err != nil {
		t.Fatal(err)
	}
	if o.Codigo != "ACT-1" || t2.Codigo != "ACX-1" {
		t.Fatalf("códigos: %s %s", o.Codigo, t2.Codigo)
	}
}

func TestCodigoConcorrente(t *testing.T) {
	a := novoAmbiente(t)
	var wg sync.WaitGroup
	var mu sync.Mutex
	codigos := map[string]bool{}
	erros := make(chan error, 20)
	for range 20 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			tf, err := a.s.Criar(context.Background(), a.u, EntradaTarefa{SetorID: &a.act, Nome: "x"})
			if err != nil {
				erros <- err
				return
			}
			mu.Lock()
			codigos[tf.Codigo] = true
			mu.Unlock()
		}()
	}
	wg.Wait()
	close(erros)
	for err := range erros {
		t.Fatal(err)
	}
	for i := 1; i <= 20; i++ {
		if !codigos[fmt.Sprintf("ACT-%d", i)] {
			t.Fatalf("faltou ACT-%d em %v", i, codigos)
		}
	}
	if len(codigos) != 20 {
		t.Fatalf("esperava 20 códigos, veio %d", len(codigos))
	}
}

func TestFilhoHerdaSetor(t *testing.T) {
	a := novoAmbiente(t)
	pai := a.criar(t, EntradaTarefa{SetorID: &a.act})
	filho := a.criar(t, EntradaTarefa{PaiID: &pai.ID})
	if filho.SetorID != a.act || filho.Codigo != "ACT-2" || filho.PaiID == nil || *filho.PaiID != pai.ID {
		t.Fatalf("filho: %+v", filho)
	}
	p, err := a.s.Obter(context.Background(), a.u, pai.ID)
	if err != nil {
		t.Fatal(err)
	}
	if !p.TemFilhos {
		t.Fatal("pai deveria ter filhos")
	}
}

func TestFilhoSetorDivergente(t *testing.T) {
	a := novoAmbiente(t)
	pai := a.criar(t, EntradaTarefa{SetorID: &a.act})
	_, err := a.s.Criar(context.Background(), a.u, EntradaTarefa{Nome: "x", PaiID: &pai.ID, SetorID: &a.fac})
	if !errors.Is(err, ErrSetorDivergente) {
		t.Fatalf("esperava ErrSetorDivergente, veio %v", err)
	}
}

func TestRaizSemSetor(t *testing.T) {
	a := novoAmbiente(t)
	_, err := a.s.Criar(context.Background(), a.u, EntradaTarefa{Nome: "x"})
	if !errors.Is(err, ErrSetorObrigatorio) {
		t.Fatalf("esperava ErrSetorObrigatorio, veio %v", err)
	}
}

func TestSetorArquivadoRecusaTarefa(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	if err := a.setores.ArquivarSetor(ctx, a.u, a.act, true); err != nil {
		t.Fatal(err)
	}
	_, err := a.s.Criar(ctx, a.u, EntradaTarefa{Nome: "x", SetorID: &a.act})
	if !errors.Is(err, ErrSetorArquivado) {
		t.Fatalf("esperava ErrSetorArquivado, veio %v", err)
	}
}

func TestValidacaoEntrada(t *testing.T) {
	a := novoAmbiente(t)
	cem, cento1, menos1 := 100, 101, -1
	casos := map[string]EntradaTarefa{
		"nome vazio":        {Nome: "  "},
		"prioridade":        {Prioridade: "altissima"},
		"progresso manual":  {ProgressoManual: &cento1},
		"lembrete negativo": {LembreteMinutosAntes: &menos1},
		"recorrência":       {Recorrencia: &Regra{Frequencia: "anual", Intervalo: 1}},
		"dia da semana":     {Janelas: []Janela{{DiasSemana: []time.Weekday{7}, Inicio: datas.HoraDoDia{Hora: 8}, Fim: datas.HoraDoDia{Hora: 9}}}},
		"hora":              {Janelas: []Janela{{DiasSemana: []time.Weekday{1}, Inicio: datas.HoraDoDia{Hora: 24}, Fim: datas.HoraDoDia{Hora: 9}}}},
		"minuto":            {Janelas: []Janela{{DiasSemana: []time.Weekday{1}, Inicio: datas.HoraDoDia{Hora: 8, Minuto: 60}, Fim: datas.HoraDoDia{Hora: 9}}}},
	}
	for nome, e := range casos {
		if e.Nome == "" {
			e.Nome = "x"
		}
		e.SetorID = &a.act
		if _, err := a.s.Criar(context.Background(), a.u, e); !errors.Is(err, ErrValidacao) {
			t.Errorf("%s: esperava ErrValidacao, veio %v", nome, err)
		}
	}
	tf := a.criar(t, EntradaTarefa{SetorID: &a.act, ProgressoManual: &cem})
	if tf.Progresso != 100 {
		t.Fatalf("progresso manual: %d", tf.Progresso)
	}
}

func TestPersisteCampos(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	ini := time.Date(2026, 12, 24, 10, 0, 0, 0, time.UTC)
	fim := ini.Add(2 * time.Hour)
	lembrete := 15
	fimRegra := datas.Data{Ano: 2027, Mes: 1, Dia: 31}
	regra := &Regra{Frequencia: FrequenciaSemanal, Intervalo: 1, DiasSemana: []time.Weekday{time.Monday}, Inicio: datas.Data{Ano: 2026, Mes: 12, Dia: 1}, Fim: &fimRegra}
	tf := a.criar(t, EntradaTarefa{
		SetorID: &a.act, Nome: " Relatório ", Prioridade: "alta", Inicio: &ini, Fim: &fim,
		Janelas:              []Janela{{DiasSemana: []time.Weekday{time.Monday, time.Friday}, Inicio: datas.HoraDoDia{Hora: 8, Minuto: 30}, Fim: datas.HoraDoDia{Hora: 12}}},
		Metas:                []Meta{{Texto: "a", Feita: true}, {Texto: "b"}},
		LembreteMinutosAntes: &lembrete, Recorrencia: regra,
	})
	o, err := a.s.Obter(ctx, a.u, tf.ID)
	if err != nil {
		t.Fatal(err)
	}
	if o.Nome != "Relatório" || o.Prioridade != "alta" || !o.Inicio.Equal(ini) || !o.Fim.Equal(fim) || !o.PeriodoEfetivo.Fim.Equal(fimRegra.FimEm(saoPaulo)) {
		t.Fatalf("tarefa: %+v", o)
	}
	if len(o.Janelas) != 1 || o.Janelas[0].Inicio != (datas.HoraDoDia{Hora: 8, Minuto: 30}) || len(o.Janelas[0].DiasSemana) != 2 || o.Janelas[0].DiasSemana[1] != time.Friday {
		t.Fatalf("janelas: %+v", o.Janelas)
	}
	if len(o.Metas) != 2 || !o.Metas[0].Feita || o.Metas[1].Texto != "b" || o.Progresso != 0 {
		t.Fatalf("metas: %+v progresso %d", o.Metas, o.Progresso)
	}
	if o.Recorrencia == nil || o.Recorrencia.Fim == nil || *o.Recorrencia.Fim != fimRegra || o.Recorrencia.DiasSemana[0] != time.Monday {
		t.Fatalf("recorrência: %+v", o.Recorrencia)
	}
	if o.LembreteMinutosAntes == nil || *o.LembreteMinutosAntes != 15 {
		t.Fatal("lembrete")
	}
}

func TestMoverParaDescendenteEhCiclo(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	raiz := a.criar(t, EntradaTarefa{SetorID: &a.act})
	atual := raiz
	for range 59 {
		atual = a.criar(t, EntradaTarefa{PaiID: &atual.ID})
	}
	if _, err := a.s.Mover(ctx, a.u, raiz.ID, &atual.ID, nil); !errors.Is(err, ErrCiclo) {
		t.Fatalf("esperava ErrCiclo, veio %v", err)
	}
	if _, err := a.s.Mover(ctx, a.u, raiz.ID, &raiz.ID, nil); !errors.Is(err, ErrCiclo) {
		t.Fatalf("para si mesma: esperava ErrCiclo, veio %v", err)
	}
	arv, err := a.s.Arvore(ctx, a.u, a.act)
	if err != nil {
		t.Fatal(err)
	}
	niveis := 0
	for n := arv; len(n) > 0; n = n[0].Filhos {
		niveis++
	}
	if len(arv) != 1 || niveis != 60 {
		t.Fatalf("árvore: %d raízes, %d níveis", len(arv), niveis)
	}
}

func TestMoverTrocaSetorDaSubarvore(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	raiz := a.criar(t, EntradaTarefa{SetorID: &a.act})
	filho := a.criar(t, EntradaTarefa{PaiID: &raiz.ID})
	neto := a.criar(t, EntradaTarefa{PaiID: &filho.ID})

	m, err := a.s.Mover(ctx, a.u, raiz.ID, nil, &a.fac)
	if err != nil {
		t.Fatal(err)
	}
	if m.SetorID != a.fac {
		t.Fatal("raiz não mudou de setor")
	}
	for _, tf := range []Tarefa{raiz, filho, neto} {
		o, err := a.s.Obter(ctx, a.u, tf.ID)
		if err != nil {
			t.Fatal(err)
		}
		if o.SetorID != a.fac || o.Codigo != tf.Codigo {
			t.Fatalf("%s: setor %v código %s", tf.Codigo, o.SetorID, o.Codigo)
		}
	}

	outra := a.criar(t, EntradaTarefa{SetorID: &a.act})
	m, err = a.s.Mover(ctx, a.u, filho.ID, &outra.ID, nil)
	if err != nil {
		t.Fatal(err)
	}
	o, _ := a.s.Obter(ctx, a.u, neto.ID)
	if m.SetorID != a.act || m.PaiID == nil || *m.PaiID != outra.ID || o.SetorID != a.act {
		t.Fatalf("mover para pai: %+v / neto %v", m, o.SetorID)
	}
	if _, err := a.s.Mover(ctx, a.u, filho.ID, &outra.ID, &a.fac); !errors.Is(err, ErrValidacao) {
		t.Fatalf("os dois destinos: esperava ErrValidacao, veio %v", err)
	}
	if _, err := a.s.Mover(ctx, a.u, filho.ID, nil, nil); !errors.Is(err, ErrValidacao) {
		t.Fatalf("nenhum destino: esperava ErrValidacao, veio %v", err)
	}
}

func TestRecorrenteSemFilhos(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	regra := &Regra{Frequencia: FrequenciaDiaria, Intervalo: 1, Inicio: datas.Data{Ano: 2026, Mes: 12, Dia: 1}}
	rec := a.criar(t, EntradaTarefa{SetorID: &a.act, Recorrencia: regra})
	if _, err := a.s.Criar(ctx, a.u, EntradaTarefa{Nome: "x", PaiID: &rec.ID}); !errors.Is(err, ErrRecorrenteSemFilhos) {
		t.Fatalf("criar: esperava ErrRecorrenteSemFilhos, veio %v", err)
	}
	solta := a.criar(t, EntradaTarefa{SetorID: &a.act})
	if _, err := a.s.Mover(ctx, a.u, solta.ID, &rec.ID, nil); !errors.Is(err, ErrRecorrenteSemFilhos) {
		t.Fatalf("mover: esperava ErrRecorrenteSemFilhos, veio %v", err)
	}
}

func TestExcluirSubarvore(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	pai := a.criar(t, EntradaTarefa{SetorID: &a.act})
	filho := a.criar(t, EntradaTarefa{PaiID: &pai.ID})
	neto := a.criar(t, EntradaTarefa{PaiID: &filho.ID})
	if err := a.s.Excluir(ctx, a.u, pai.ID); err != nil {
		t.Fatal(err)
	}
	for _, id := range []uuid.UUID{pai.ID, filho.ID, neto.ID} {
		if _, err := a.s.Obter(ctx, a.u, id); !errors.Is(err, ErrNaoEncontrado) {
			t.Fatalf("esperava ErrNaoEncontrado, veio %v", err)
		}
	}
	if err := a.s.Excluir(ctx, a.u, pai.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("excluir de novo: %v", err)
	}
}

func TestTarefaDeOutroUsuario(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	tf := a.criar(t, EntradaTarefa{SetorID: &a.act})
	var outro uuid.UUID
	if err := a.pool.QueryRow(ctx, `INSERT INTO usuarios (nome, email) VALUES ('O', 'o@exemplo.com') RETURNING id`).Scan(&outro); err != nil {
		t.Fatal(err)
	}
	if _, err := a.s.Obter(ctx, outro, tf.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("obter: %v", err)
	}
	if _, err := a.s.Criar(ctx, outro, EntradaTarefa{Nome: "x", PaiID: &tf.ID}); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("criar filho: %v", err)
	}
	if _, err := a.s.Criar(ctx, outro, EntradaTarefa{Nome: "x", SetorID: &a.act}); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("criar no setor alheio: %v", err)
	}
	if _, err := a.s.Mover(ctx, outro, tf.ID, nil, &a.fac); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("mover: %v", err)
	}
	if err := a.s.Excluir(ctx, outro, tf.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("excluir: %v", err)
	}
	if _, err := a.s.Arvore(ctx, outro, a.act); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("árvore: %v", err)
	}
}

func TestPrefixoReusadoContinuaNumeracao(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	a.criar(t, EntradaTarefa{SetorID: &a.act})
	if _, err := a.setores.EditarSetor(ctx, a.u, a.act, "Activit", "XYZ", nil, nil); err != nil {
		t.Fatal(err)
	}
	b, err := a.setores.CriarSetor(ctx, a.u, "Outro", "ACT", nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	tf, err := a.s.Criar(ctx, a.u, EntradaTarefa{Nome: "x", SetorID: &b.ID})
	if err != nil {
		t.Fatal(err)
	}
	if tf.Codigo != "ACT-2" {
		t.Fatalf("código: %s", tf.Codigo)
	}
}
