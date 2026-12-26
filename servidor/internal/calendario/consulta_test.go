package calendario

import (
	"context"
	"slices"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/datas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
	"github.com/turos22/Dion/servidor/internal/testebanco"
)

var agoraFixo = time.Date(2026, 12, 10, 15, 0, 0, 0, time.UTC) // 12:00 em São Paulo

type amb struct {
	c       *Consulta
	t       *tarefas.Servico
	setores *cadastros.Repositorio
	u, act  uuid.UUID
}

func novoAmb(t *testing.T) amb {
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
	agora := func() time.Time { return agoraFixo }
	ts := tarefas.NovoServico(pool, setores, agora)
	return amb{NovaConsulta(pool, ts, agora), ts, setores, u, act.ID}
}

func (a amb) criar(t *testing.T, e tarefas.EntradaTarefa) tarefas.Tarefa {
	t.Helper()
	if e.Nome == "" {
		e.Nome = "tarefa"
	}
	if e.PaiID == nil {
		e.SetorID = &a.act
	}
	tf, err := a.t.Criar(context.Background(), a.u, e)
	if err != nil {
		t.Fatal(err)
	}
	return tf
}

func periodo(ini, fim *datas.Data) tarefas.EntradaTarefa {
	return tarefas.EntradaTarefa{DiaInteiro: ini != nil || fim != nil, InicioDia: ini, FimDia: fim}
}

func ids(itens []Item) []uuid.UUID {
	r := []uuid.UUID{}
	for _, it := range itens {
		r = append(r, it.TarefaID)
	}
	return r
}

func TestHojeAtrasadaNoTopo(t *testing.T) {
	a := novoAmb(t)
	ctx := context.Background()
	atrasada := a.criar(t, periodo(nil, ptr(dz(9))))
	doDia := a.criar(t, periodo(ptr(dz(10)), ptr(dz(10))))
	h, err := a.c.Hoje(ctx, a.u)
	if err != nil {
		t.Fatal(err)
	}
	if h.Data != dz(10) {
		t.Fatalf("data = %s", h.Data)
	}
	if len(h.Atrasadas) != 1 || h.Atrasadas[0].TarefaID != atrasada.ID || !h.Atrasadas[0].Atrasada {
		t.Fatalf("atrasadas = %+v", h.Atrasadas)
	}
	if got := ids(h.DoDia); !slices.Equal(got, []uuid.UUID{doDia.ID}) {
		t.Fatalf("doDia = %v", got)
	}
}

func TestPaiNaoApareceSoFolhas(t *testing.T) {
	a := novoAmb(t)
	pai := a.criar(t, tarefas.EntradaTarefa{Nome: "Pai"})
	f1 := periodo(ptr(dz(10)), ptr(dz(12)))
	f1.PaiID, f1.Nome = &pai.ID, "F1"
	f2 := periodo(ptr(dz(10)), ptr(dz(10)))
	f2.PaiID, f2.Nome = &pai.ID, "F2"
	t1, t2 := a.criar(t, f1), a.criar(t, f2)
	itens, err := a.c.Dia(context.Background(), a.u, dz(10))
	if err != nil {
		t.Fatal(err)
	}
	got := ids(itens)
	if len(got) != 2 || !slices.Contains(got, t1.ID) || !slices.Contains(got, t2.ID) {
		t.Fatalf("itens = %+v", itens)
	}
	for _, it := range itens {
		if !slices.Equal(it.Caminho, []string{"Pai"}) || it.SetorNome != "Activit" {
			t.Fatalf("item = %+v", it)
		}
	}
}

func TestSetorArquivadoSome(t *testing.T) {
	a := novoAmb(t)
	ctx := context.Background()
	a.criar(t, periodo(ptr(dz(10)), ptr(dz(10))))
	a.criar(t, periodo(nil, ptr(dz(9))))
	a.criar(t, tarefas.EntradaTarefa{})
	if err := a.setores.ArquivarSetor(ctx, a.u, a.act, true); err != nil {
		t.Fatal(err)
	}
	dia, err := a.c.Dia(ctx, a.u, dz(10))
	if err != nil {
		t.Fatal(err)
	}
	h, err := a.c.Hoje(ctx, a.u)
	if err != nil {
		t.Fatal(err)
	}
	ab, err := a.c.EmAberto(ctx, a.u)
	if err != nil {
		t.Fatal(err)
	}
	if len(dia)+len(h.Atrasadas)+len(h.DoDia)+len(ab) != 0 {
		t.Fatalf("dia=%v hoje=%+v emAberto=%v", dia, h, ab)
	}
}

func TestEmAberto(t *testing.T) {
	a := novoAmb(t)
	sem := a.criar(t, tarefas.EntradaTarefa{})
	a.criar(t, periodo(ptr(dz(10)), nil))
	ab, err := a.c.EmAberto(context.Background(), a.u)
	if err != nil {
		t.Fatal(err)
	}
	if got := ids(ab); !slices.Equal(got, []uuid.UUID{sem.ID}) {
		t.Fatalf("emAberto = %v", got)
	}
}

func TestMesAgrupaPorDia(t *testing.T) {
	a := novoAmb(t)
	tf := a.criar(t, periodo(&datas.Data{Ano: 2026, Mes: 11, Dia: 30}, ptr(dz(2))))
	m, err := a.c.Mes(context.Background(), a.u, 2026, time.December)
	if err != nil {
		t.Fatal(err)
	}
	for _, dia := range []int{1, 2} {
		if got := ids(m[dz(dia)]); !slices.Equal(got, []uuid.UUID{tf.ID}) {
			t.Fatalf("dia %d = %v", dia, got)
		}
	}
	if len(m[dz(3)]) != 0 {
		t.Fatalf("dia 3 = %v", m[dz(3)])
	}
	if _, ok := m[datas.Data{Ano: 2026, Mes: 11, Dia: 30}]; ok {
		t.Fatal("mês não deveria incluir novembro")
	}
}

func TestHojeAtrasadaComHora(t *testing.T) {
	a := novoAmb(t)
	ctx := context.Background()
	sp, _ := time.LoadLocation("America/Sao_Paulo")
	fim := time.Date(2026, 12, 10, 10, 0, 0, 0, sp)
	ini := fim.Add(-time.Hour)
	tf := a.criar(t, tarefas.EntradaTarefa{Inicio: &ini, Fim: &fim})
	a.c.agora = func() time.Time { return time.Date(2026, 12, 10, 11, 0, 0, 0, sp) }
	h, err := a.c.Hoje(ctx, a.u)
	if err != nil {
		t.Fatal(err)
	}
	if got := ids(h.Atrasadas); !slices.Equal(got, []uuid.UUID{tf.ID}) {
		t.Fatalf("atrasadas = %v", got)
	}
	if len(h.DoDia) != 0 {
		t.Fatalf("doDia = %v", ids(h.DoDia))
	}
}
