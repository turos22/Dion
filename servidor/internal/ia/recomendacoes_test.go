package ia

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/turos22/Dion/servidor/internal/datas"
)

func TestRecomendacoesGeraUmaVezEDispensa(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	ana := novoUsuario(t, a.pool, "ana@exemplo.com")
	a.popular(ana, "a")
	var codigo string
	if err := a.pool.QueryRow(ctx, `SELECT codigo FROM tarefas WHERE usuario_id = $1 AND nome LIKE 'Lavar%'`, ana).Scan(&codigo); err != nil {
		t.Fatal(err)
	}
	longo := strings.Repeat("x", 200)
	final := `{"recomendacoes":[{"titulo":"Lavar a louça cedo","motivo":"está para hoje","codigo":"` + codigo + `"},` +
		`{"titulo":"` + longo + `","motivo":"` + longo + `","codigo":null},{"titulo":"T3","motivo":"m","codigo":"NAO-EXISTE"},{"titulo":"T4","motivo":"m","codigo":null}]}`
	f := &Falso{Roteiro: []Resposta{
		{Conteudo: assistente(`{"type":"tool_use","id":"t1","name":"agenda_do_dia","input":{"data":"2026-12-27"}}`), Parada: ParadaFerramenta,
			Chamadas: []Chamada{{ID: "t1", Nome: "agenda_do_dia", Entrada: json.RawMessage(`{"data":"2026-12-27"}`)}}, Uso: Uso{Entrada: 100}},
		{Conteudo: assistente(`{"type":"text","text":"x"}`), Texto: final, Parada: ParadaFim, Uso: Uso{Saida: 50}},
	}}
	rec := NovoRecomendador(a.pool, a.repo, f, a.f, 10, time.Now)
	l, err := rec.Hoje(ctx, ana)
	if err != nil {
		t.Fatal(err)
	}
	if len(l) != 3 || l[0].Titulo != "Lavar a louça cedo" || l[0].TarefaID == nil || l[1].TarefaID != nil || l[2].TarefaID != nil {
		t.Fatalf("recomendações: %+v", l)
	}
	if n := len([]rune(l[1].Titulo)); n != 80 {
		t.Fatalf("título cortado em 80, veio %d", n)
	}
	if n := len([]rune(l[1].Motivo)); n != 160 {
		t.Fatalf("motivo cortado em 160, veio %d", n)
	}
	p := f.Pedidos[0]
	if p.Formato == nil || len(p.Ferramentas) != 5 || !strings.Contains(p.Sistema, "Hoje é") {
		t.Fatalf("pedido: %+v", p)
	}
	for _, d := range p.Ferramentas {
		if d.Nome == "propor_tarefa" {
			t.Fatal("recomendações não podem propor tarefa")
		}
	}
	if !strings.Contains(string(f.Pedidos[1].Mensagens[2]), "tool_result") {
		t.Fatalf("segundo pedido sem tool_result: %s", f.Pedidos[1].Mensagens)
	}
	var usos int
	_ = a.pool.QueryRow(ctx, `SELECT count(*) FROM ia_uso WHERE operacao = 'recomendacoes'`).Scan(&usos)
	if usos != 2 {
		t.Fatalf("uso registrado: %d", usos)
	}
	// Segunda chamada não gera de novo (o roteiro acabou: geraria erro).
	if l2, err := rec.Hoje(ctx, ana); err != nil || len(l2) != 3 {
		t.Fatalf("segunda: %+v %v", l2, err)
	}
	if err := rec.Dispensar(ctx, ana, l[0].ID); err != nil {
		t.Fatal(err)
	}
	if l3, _ := rec.Hoje(ctx, ana); len(l3) != 2 {
		t.Fatalf("após dispensar: %+v", l3)
	}
	bia := novoUsuario(t, a.pool, "bia@exemplo.com")
	if err := rec.Dispensar(ctx, bia, l[1].ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("dispensar alheia: %v", err)
	}
}

func TestRecomendacoesFalhaETetoDeixamDiaVazio(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	ana := novoUsuario(t, a.pool, "ana@exemplo.com")
	f := &Falso{Erro: errors.New("rede")}
	rec := NovoRecomendador(a.pool, a.repo, f, a.f, 10, time.Now)
	if l, err := rec.Hoje(ctx, ana); err != nil || len(l) != 0 {
		t.Fatalf("falha: %+v %v", l, err)
	}
	f.Erro = nil
	f.Roteiro = []Resposta{{Texto: `{"recomendacoes":[{"titulo":"a","motivo":"b","codigo":null}]}`, Parada: ParadaFim}}
	if l, _ := rec.Hoje(ctx, ana); len(l) != 0 || len(f.Pedidos) != 1 {
		t.Fatalf("não deve tentar de novo no mesmo dia: %+v, pedidos %d", l, len(f.Pedidos))
	}

	bia := novoUsuario(t, a.pool, "bia@exemplo.com")
	caro := &Falso{}
	teto := NovoRecomendador(a.pool, a.repo, caro, a.f, 0, time.Now)
	if l, err := teto.Hoje(ctx, bia); err != nil || len(l) != 0 || len(caro.Pedidos) != 0 {
		t.Fatalf("teto: %+v %v %d", l, err, len(caro.Pedidos))
	}

	recusa := &Falso{Roteiro: []Resposta{{Parada: ParadaRecusa}}}
	cleo := novoUsuario(t, a.pool, "cleo@exemplo.com")
	if l, err := NovoRecomendador(a.pool, a.repo, recusa, a.f, 10, time.Now).Hoje(ctx, cleo); err != nil || len(l) != 0 {
		t.Fatalf("recusa: %+v %v", l, err)
	}
}

func TestRodarPendentesRespeitaAs5h(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	ana := novoUsuario(t, a.pool, "ana@exemplo.com") // fuso padrão: America/Sao_Paulo
	loc, _ := time.LoadLocation("America/Sao_Paulo")
	agora := time.Date(2026, 12, 28, 4, 59, 0, 0, loc)
	f := &Falso{Roteiro: []Resposta{{Texto: `{"recomendacoes":[{"titulo":"a","motivo":"b","codigo":null}]}`, Parada: ParadaFim}}}
	rec := NovoRecomendador(a.pool, a.repo, f, a.f, 10, func() time.Time { return agora })
	rec.RodarPendentes(ctx)
	if len(f.Pedidos) != 0 {
		t.Fatal("gerou antes das 05:00")
	}
	agora = agora.Add(2 * time.Minute)
	rec.RodarPendentes(ctx)
	rec.RodarPendentes(ctx)
	if len(f.Pedidos) != 1 {
		t.Fatalf("pedidos: %d", len(f.Pedidos))
	}
	l, err := rec.Listar(ctx, ana, datas.DeInstante(agora, loc))
	if err != nil || len(l) != 1 {
		t.Fatalf("listar: %+v %v", l, err)
	}
}
