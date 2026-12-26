package agenda

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/calendario"
	"github.com/turos22/Dion/servidor/internal/datas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
)

func estadoPtr(e tarefas.EstadoOcorrencia) *tarefas.EstadoOcorrencia { return &e }

func TestEventosDesejados(t *testing.T) {
	d := datas.Data{Ano: 2026, Mes: 12, Dia: 10}
	id1, id2, id3, id4 := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	trinta := 30
	oito := datas.HoraDoDia{Hora: 8}
	nove := datas.HoraDoDia{Hora: 9, Minuto: 30}
	itens := map[datas.Data][]calendario.Item{d: {
		{TarefaID: id1, Codigo: "ACT-1", Nome: "Inteiro", SetorNome: "Activit", Caminho: []string{"Pai"}, DiaInteiro: true,
			Lembrete: &trinta, LembreteDestino: tarefas.DestinoGoogle},
		{TarefaID: id2, Codigo: "ACT-2", Nome: "Hora", SetorNome: "Activit", Hora: &oito, HoraFim: &nove,
			Lembrete: &trinta, LembreteDestino: tarefas.DestinoApp},
		{TarefaID: id3, Codigo: "ACT-3", Nome: "Feita", SetorNome: "Activit", DiaInteiro: true, Ocorrencia: estadoPtr(tarefas.OcorrenciaFeita)},
		{TarefaID: id4, Codigo: "ACT-4", Nome: "Pendente", SetorNome: "Activit", Hora: &oito, Ocorrencia: estadoPtr(tarefas.OcorrenciaPendente),
			Lembrete: &trinta, LembreteDestino: tarefas.DestinoAmbos},
	}}
	ev := eventosDesejados(itens, "America/Sao_Paulo")
	if len(ev) != 3 {
		t.Fatalf("esperava 3, veio %d", len(ev))
	}
	if _, ok := ev[idEvento(id3, d)]; ok {
		t.Fatal("ocorrência feita não deveria entrar")
	}
	e1 := ev[idEvento(id1, d)]
	if !e1.DiaInteiro || e1.Data != d || e1.DataFim != d || e1.Titulo != "Inteiro" || e1.Descricao != "Activit › Pai\nACT-1" ||
		e1.LembreteMin == nil || *e1.LembreteMin != 30 || e1.ID != idEvento(id1, d) {
		t.Fatalf("dia inteiro: %+v", e1)
	}
	sp, _ := time.LoadLocation("America/Sao_Paulo")
	e2 := ev[idEvento(id2, d)]
	if e2.DiaInteiro || !e2.Inicio.Equal(time.Date(2026, 12, 10, 8, 0, 0, 0, sp)) || !e2.Fim.Equal(time.Date(2026, 12, 10, 9, 30, 0, 0, sp)) ||
		e2.LembreteMin != nil || e2.Fuso != "America/Sao_Paulo" {
		t.Fatalf("com hora: %+v", e2)
	}
	e4 := ev[idEvento(id4, d)]
	if e4.LembreteMin == nil || !e4.Fim.Equal(e4.Inicio.Add(30*time.Minute)) {
		t.Fatalf("ambos: %+v", e4)
	}
	if len(idEvento(id1, d)) != 64 {
		t.Fatal("id deve ser sha256 hex")
	}
}

type ambienteRec struct {
	*ambienteInteg
	tar   *tarefas.Servico
	rec   *Reconciliador
	setor uuid.UUID
	hoje  datas.Data
}

func novoAmbienteRec(t *testing.T) *ambienteRec {
	t.Helper()
	a := novoAmbienteInteg(t)
	*a.agora = time.Now()
	cad := cadastros.NovoRepositorio(a.pool)
	s, err := cad.CriarSetor(context.Background(), a.u, "Activit", "ACT", nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	tar := tarefas.NovoServico(a.pool, cad, time.Now)
	cons := calendario.NovaConsulta(a.pool, tar, time.Now)
	sp, _ := time.LoadLocation("America/Sao_Paulo")
	r := &ambienteRec{ambienteInteg: a, tar: tar, setor: s.ID, hoje: datas.DeInstante(time.Now(), sp)}
	r.rec = NovoReconciliador(a.pool, cons, a.integ, a.cliente, func() time.Time { return *a.agora })
	conectar(t, a)
	return r
}

func (r *ambienteRec) criar(t *testing.T, nome string, dia datas.Data) tarefas.Tarefa {
	t.Helper()
	tf, err := r.tar.Criar(context.Background(), r.u, tarefas.EntradaTarefa{SetorID: &r.setor, Nome: nome, DiaInteiro: true, InicioDia: &dia, FimDia: &dia})
	if err != nil {
		t.Fatal(err)
	}
	return tf
}

func (r *ambienteRec) reconciliar(t *testing.T) {
	t.Helper()
	if err := r.rec.Reconciliar(context.Background(), r.u); err != nil {
		t.Fatal(err)
	}
}

func (r *ambienteRec) zerar() {
	r.cliente.mu.Lock()
	r.cliente.salvos, r.cliente.excluidos = nil, nil
	r.cliente.mu.Unlock()
}

func TestReconciliarCiclo(t *testing.T) {
	r := novoAmbienteRec(t)
	ctx := context.Background()
	a := r.criar(t, "A", r.hoje)
	r.criar(t, "B", r.hoje.Somar(3))
	r.criar(t, "Longe", r.hoje.Somar(200))
	r.reconciliar(t)
	if len(r.cliente.salvos) != 2 {
		t.Fatalf("primeira: %d", len(r.cliente.salvos))
	}
	s, _ := r.integ.Situacao(ctx, r.u)
	if s.UltimoEnvio == nil || s.UltimoErro != nil {
		t.Fatalf("situação: %+v", s)
	}
	r.zerar()
	r.reconciliar(t)
	if len(r.cliente.salvos)+len(r.cliente.excluidos) != 0 {
		t.Fatal("segunda deveria ser vazia")
	}
	nome := "A2"
	if _, err := r.tar.Editar(ctx, r.u, a.ID, tarefas.EdicaoTarefa{Nome: &nome}, false); err != nil {
		t.Fatal(err)
	}
	r.reconciliar(t)
	if len(r.cliente.salvos) != 1 || r.cliente.salvos[0].Titulo != "A2" {
		t.Fatalf("edição: %+v", r.cliente.salvos)
	}
	r.zerar()
	if _, err := r.tar.Concluir(ctx, r.u, a.ID, false); err != nil {
		t.Fatal(err)
	}
	r.reconciliar(t)
	if len(r.cliente.excluidos) != 1 || r.cliente.excluidos[0] != idEvento(a.ID, r.hoje) || len(r.cliente.salvos) != 0 {
		t.Fatalf("conclusão: %+v %+v", r.cliente.excluidos, r.cliente.salvos)
	}
}

func TestReconciliarRevogado(t *testing.T) {
	r := novoAmbienteRec(t)
	r.criar(t, "A", r.hoje)
	r.cliente.errSalvar = func(Evento) error { return ErrAcessoRevogado }
	_ = r.rec.Reconciliar(context.Background(), r.u)
	s, _ := r.integ.Situacao(context.Background(), r.u)
	if !s.Revogada || s.Conectada {
		t.Fatalf("%+v", s)
	}
	r.cliente.errSalvar = nil
	r.reconciliar(t)
	if len(r.cliente.salvos) != 0 {
		t.Fatal("revogada não deveria tentar")
	}
}

func TestReconciliarAgendaSumiu(t *testing.T) {
	r := novoAmbienteRec(t)
	r.criar(t, "A", r.hoje)
	r.criar(t, "B", r.hoje.Somar(1))
	r.reconciliar(t)
	r.zerar()
	r.criar(t, "C", r.hoje.Somar(2))
	vez := 0
	r.cliente.errSalvar = func(Evento) error {
		vez++
		if vez == 1 {
			return ErrAgendaSumiu
		}
		return nil
	}
	r.reconciliar(t)
	if len(r.cliente.agendas) != 2 || len(r.cliente.salvos) != 3 {
		t.Fatalf("agendas=%v salvos=%d", r.cliente.agendas, len(r.cliente.salvos))
	}
	_, ag, _ := r.integ.credenciais(context.Background(), r.u)
	if ag != "agenda-2" {
		t.Fatalf("agenda: %q", ag)
	}
}

func TestReconciliarErroGenerico(t *testing.T) {
	r := novoAmbienteRec(t)
	ctx := context.Background()
	r.criar(t, "A", r.hoje)
	r.cliente.errSalvar = func(Evento) error { return errors.New("google respondeu status 500") }
	if err := r.rec.Reconciliar(ctx, r.u); err == nil {
		t.Fatal("esperava erro")
	}
	var falhas int
	var prox time.Time
	var msg string
	if err := r.pool.QueryRow(ctx, `SELECT falhas, proxima_tentativa, ultimo_erro FROM integracoes_google WHERE usuario_id = $1`, r.u).
		Scan(&falhas, &prox, &msg); err != nil {
		t.Fatal(err)
	}
	if falhas != 1 || prox.Sub(*r.agora) < 119*time.Second || prox.Sub(*r.agora) > 121*time.Second || msg == "" {
		t.Fatalf("falhas=%d prox=%v msg=%q", falhas, prox.Sub(*r.agora), msg)
	}
	devidos, err := r.rec.devidos(ctx)
	if err != nil || len(devidos) != 0 {
		t.Fatalf("em backoff não deveria ser devido: %v %v", devidos, err)
	}
	*r.agora = r.agora.Add(3 * time.Minute)
	devidos, _ = r.rec.devidos(ctx)
	if len(devidos) != 1 {
		t.Fatalf("depois do backoff: %v", devidos)
	}
	r.cliente.errSalvar = nil
	r.reconciliar(t)
	_ = r.pool.QueryRow(ctx, `SELECT falhas FROM integracoes_google WHERE usuario_id = $1`, r.u).Scan(&falhas)
	if falhas != 0 {
		t.Fatalf("falhas=%d", falhas)
	}
}

func TestReconciliarConcorrente(t *testing.T) {
	r := novoAmbienteRec(t)
	for i := range 5 {
		r.criar(t, "T", r.hoje.Somar(i))
	}
	liberar := make(chan struct{})
	var uma sync.Once
	r.cliente.errSalvar = func(Evento) error {
		uma.Do(func() { <-liberar })
		return nil
	}
	var wg sync.WaitGroup
	wg.Add(1)
	go func() { defer wg.Done(); _ = r.rec.Reconciliar(context.Background(), r.u) }()
	time.Sleep(200 * time.Millisecond)
	if err := r.rec.Reconciliar(context.Background(), r.u); err != nil {
		t.Fatal(err)
	}
	close(liberar)
	wg.Wait()
	if len(r.cliente.salvos) != 5 {
		t.Fatalf("esperava um único lote de 5, veio %d", len(r.cliente.salvos))
	}
}

func TestCutucarRodar(t *testing.T) {
	r := novoAmbienteRec(t)
	r.criar(t, "A", r.hoje)
	ctx, cancelar := context.WithCancel(context.Background())
	fim := make(chan struct{})
	go func() { r.rec.Rodar(ctx, time.Hour); close(fim) }()
	r.rec.Cutucar(r.u)
	prazo := time.Now().Add(5 * time.Second)
	for {
		r.cliente.mu.Lock()
		n := len(r.cliente.salvos)
		r.cliente.mu.Unlock()
		if n == 1 {
			break
		}
		if time.Now().After(prazo) {
			t.Fatal("cutucão não reconciliou")
		}
		time.Sleep(20 * time.Millisecond)
	}
	cancelar()
	<-fim
}
