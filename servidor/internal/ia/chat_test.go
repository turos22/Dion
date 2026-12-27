package ia

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"testing"
	"time"
)

func assistente(blocos string) json.RawMessage {
	return json.RawMessage(`{"role":"assistant","content":[` + blocos + `]}`)
}

func coletar() (*[]Evento, func(Evento)) {
	var evs []Evento
	return &evs, func(e Evento) { evs = append(evs, e) }
}

func tipos(evs []Evento) string {
	var s []string
	for _, e := range evs {
		s = append(s, e.Tipo)
	}
	return strings.Join(s, ",")
}

func TestChatLacoComFerramenta(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	ana := novoUsuario(t, a.pool, "ana@exemplo.com")
	a.popular(ana, "a")
	c, _ := a.repo.CriarConversa(ctx, ana)
	pensa := `{"type":"thinking","thinking":"","signature":"sig+/=="}`
	uso := `{"type":"tool_use","id":"toolu_1","name":"propor_tarefa","input":{"nome":"Comprar pão","area":"Casa a","data":null,"hora":null,"prioridade":null,"descricao":null}}`
	f := &Falso{Roteiro: []Resposta{
		{Conteudo: assistente(pensa + `,{"type":"text","text":"Vou propor."},` + uso), Texto: "Vou propor.", Parada: ParadaFerramenta,
			Chamadas: []Chamada{{ID: "toolu_1", Nome: "propor_tarefa", Entrada: json.RawMessage(`{"nome":"Comprar pão","area":"Casa a","data":null,"hora":null,"prioridade":null,"descricao":null}`)}},
			Uso:      Uso{Entrada: 1000, Saida: 100}},
		{Conteudo: assistente(`{"type":"text","text":"Pronto."}`), Texto: "Pronto.", Parada: ParadaFim},
	}}
	chat := NovoChat(a.pool, a.repo, f, a.f, 10, time.Now)
	evs, emitir := coletar()
	if err := chat.Enviar(ctx, ana, c.ID, "  me lembre de comprar pão ", emitir); err != nil {
		t.Fatal(err)
	}
	if tipos(*evs) != "texto,proposta,texto,fim" || (*evs)[1].Proposta.Dados.Nome != "Comprar pão" {
		t.Fatalf("eventos: %+v", *evs)
	}
	if len(f.Pedidos) != 2 {
		t.Fatalf("pedidos: %d", len(f.Pedidos))
	}
	seg := f.Pedidos[1].Mensagens
	if len(seg) != 3 || string(seg[1]) != string(f.Pedidos[1].Mensagens[1]) || !strings.Contains(string(seg[1]), `"signature":"sig+/=="`) ||
		!strings.Contains(string(seg[2]), `"tool_result"`) || !strings.Contains(string(seg[2]), `"toolu_1"`) {
		t.Fatalf("segundo pedido: %s", seg)
	}
	if len(f.Pedidos[0].Ferramentas) != 6 || !strings.Contains(f.Pedidos[0].Sistema, "Hoje é") {
		t.Fatalf("primeiro pedido: %+v", f.Pedidos[0])
	}
	ms, _ := a.repo.Mensagens(ctx, ana, c.ID)
	if len(ms) != 4 {
		t.Fatalf("histórico: %d", len(ms))
	}
	// Nova mensagem: o histórico anterior vai como prefixo idêntico (só acréscimo).
	f.Roteiro = []Resposta{{Conteudo: assistente(`{"type":"text","text":"Ok."}`), Texto: "Ok.", Parada: ParadaFim}}
	if err := chat.Enviar(ctx, ana, c.ID, "obrigado", emitir); err != nil {
		t.Fatal(err)
	}
	ter := f.Pedidos[2].Mensagens
	if len(ter) != 5 {
		t.Fatalf("terceiro pedido: %d", len(ter))
	}
	for i, m := range ms {
		if string(ter[i]) != string(m.Conteudo) {
			t.Fatalf("mensagem %d mudou", i)
		}
	}
	if conv, _ := a.repo.ObterConversa(ctx, ana, c.ID); conv.Titulo != "me lembre de comprar pão" {
		t.Fatalf("título: %q", conv.Titulo)
	}
	var usos int
	_ = a.pool.QueryRow(ctx, `SELECT count(*) FROM ia_uso WHERE operacao = 'chat'`).Scan(&usos)
	if usos != 3 {
		t.Fatalf("usos: %d", usos)
	}
	if TextoVisivel(ms[1].Conteudo) != "Vou propor." || TextoVisivel(ms[2].Conteudo) != "" {
		t.Fatal("texto visível")
	}
}

func TestChatTetoRecusaEErros(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	ana := novoUsuario(t, a.pool, "ana@exemplo.com")
	bia := novoUsuario(t, a.pool, "bia@exemplo.com")
	c, _ := a.repo.CriarConversa(ctx, ana)
	f := &Falso{Roteiro: []Resposta{{Parada: ParadaRecusa, Uso: Uso{Entrada: 5}}}}
	chat := NovoChat(a.pool, a.repo, f, a.f, 10, time.Now)
	_, emitir := coletar()
	if err := chat.Enviar(ctx, bia, c.ID, "oi", emitir); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("outro usuário: %v", err)
	}
	if err := chat.Enviar(ctx, ana, c.ID, "   ", emitir); !errors.Is(err, ErrTextoInvalido) {
		t.Fatalf("vazio: %v", err)
	}
	evs, emitir := coletar()
	if err := chat.Enviar(ctx, ana, c.ID, "algo", emitir); err != nil {
		t.Fatal(err)
	}
	if tipos(*evs) != "erro" || (*evs)[0].Codigo != "recusa" {
		t.Fatalf("recusa: %+v", *evs)
	}
	if ms, _ := a.repo.Mensagens(ctx, ana, c.ID); len(ms) != 2 || TextoVisivel(ms[1].Conteudo) != textoDeRecusa {
		t.Fatalf("histórico da recusa: %v", ms)
	}
	f.Erro = errors.New("rede")
	evs, emitir = coletar()
	_ = chat.Enviar(ctx, ana, c.ID, "de novo", emitir)
	if tipos(*evs) != "erro" || (*evs)[0].Codigo != "falha_ia" {
		t.Fatalf("falha: %+v", *evs)
	}
	if err := a.repo.RegistrarUso(ctx, bia, "chat", "x", Uso{}, 10); err != nil {
		t.Fatal(err)
	}
	antes := len(f.Pedidos)
	if err := chat.Enviar(ctx, ana, c.ID, "mais", emitir); !errors.Is(err, ErrTeto) || len(f.Pedidos) != antes {
		t.Fatalf("teto: %v", err)
	}
}
