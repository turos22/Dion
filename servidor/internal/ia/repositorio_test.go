package ia

import (
	"context"
	"encoding/json"
	"errors"
	"testing"
	"time"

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

func TestConversasEMensagens(t *testing.T) {
	pool := testebanco.Novo(t)
	r := NovoRepositorio(pool)
	ctx := context.Background()
	a := novoUsuario(t, pool, "ana@exemplo.com")
	b := novoUsuario(t, pool, "bia@exemplo.com")

	c, err := r.CriarConversa(ctx, a)
	if err != nil {
		t.Fatal(err)
	}
	// Bytes exatos, com espaços e ordem de chaves incomum: o banco não pode reescrever.
	bruto := json.RawMessage(`{"role":"assistant","content":[{"type":"thinking","thinking":"x","signature":"abc=="},{"type":"text","text":"oi"}]}`)
	if err := r.AcrescentarMensagem(ctx, a, c.ID, "user", json.RawMessage(`{"role":"user","content":[{"type":"text","text":"olá"}]}`)); err != nil {
		t.Fatal(err)
	}
	if err := r.AcrescentarMensagem(ctx, a, c.ID, "assistant", bruto); err != nil {
		t.Fatal(err)
	}
	ms, err := r.Mensagens(ctx, a, c.ID)
	if err != nil || len(ms) != 2 {
		t.Fatalf("mensagens: %v %v", ms, err)
	}
	if string(ms[1].Conteudo) != string(bruto) || ms[0].Papel != "user" {
		t.Fatalf("conteúdo alterado: %s", ms[1].Conteudo)
	}
	if _, err := r.Mensagens(ctx, b, c.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("outro usuário leu: %v", err)
	}
	if err := r.AcrescentarMensagem(ctx, b, c.ID, "user", json.RawMessage(`{}`)); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("outro usuário escreveu: %v", err)
	}
	if _, err := r.ObterConversa(ctx, b, c.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("outro usuário obteve: %v", err)
	}
	if err := r.DefinirTitulo(ctx, a, c.ID, "Planejar semana"); err != nil {
		t.Fatal(err)
	}
	if x, _ := r.ObterConversa(ctx, a, c.ID); x.Titulo != "Planejar semana" {
		t.Fatalf("título: %+v", x)
	}
}

func TestListarConversas20Ultimas(t *testing.T) {
	pool := testebanco.Novo(t)
	r := NovoRepositorio(pool)
	ctx := context.Background()
	a := novoUsuario(t, pool, "ana@exemplo.com")
	b := novoUsuario(t, pool, "bia@exemplo.com")
	var ultima uuid.UUID
	for i := 0; i < 22; i++ {
		c, err := r.CriarConversa(ctx, a)
		if err != nil {
			t.Fatal(err)
		}
		ultima = c.ID
	}
	if _, err := r.CriarConversa(ctx, b); err != nil {
		t.Fatal(err)
	}
	l, err := r.ListarConversas(ctx, a)
	if err != nil || len(l) != 20 || l[0].ID != ultima {
		t.Fatalf("lista: %d %v", len(l), err)
	}
}

func TestPropostas(t *testing.T) {
	pool := testebanco.Novo(t)
	r := NovoRepositorio(pool)
	ctx := context.Background()
	a := novoUsuario(t, pool, "ana@exemplo.com")
	b := novoUsuario(t, pool, "bia@exemplo.com")
	c, _ := r.CriarConversa(ctx, a)
	p, err := r.CriarProposta(ctx, a, c.ID, DadosProposta{Nome: "Ligar", SetorID: uuid.New(), Prioridade: "alta"})
	if err != nil || p.Estado != "pendente" {
		t.Fatalf("criar: %+v %v", p, err)
	}
	if _, err := r.ObterProposta(ctx, b, p.ID); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("outro usuário: %v", err)
	}
	tarefa := uuid.New()
	if err := r.ResolverProposta(ctx, a, p.ID, "criada", &tarefa); err != nil {
		t.Fatal(err)
	}
	if err := r.ResolverProposta(ctx, a, p.ID, "descartada", nil); !errors.Is(err, ErrPropostaResolvida) {
		t.Fatalf("resolver duas vezes: %v", err)
	}
	l, err := r.PropostasDaConversa(ctx, a, c.ID)
	if err != nil || len(l) != 1 || l[0].Estado != "criada" || *l[0].TarefaID != tarefa || l[0].Dados.Nome != "Ligar" {
		t.Fatalf("lista: %+v %v", l, err)
	}
}

func TestCustoDoMes(t *testing.T) {
	pool := testebanco.Novo(t)
	r := NovoRepositorio(pool)
	ctx := context.Background()
	a := novoUsuario(t, pool, "ana@exemplo.com")
	if err := r.RegistrarUso(ctx, a, "chat", "claude-opus-5-5", Uso{Entrada: 1000, Saida: 100}, 0.006); err != nil {
		t.Fatal(err)
	}
	if err := r.RegistrarUso(ctx, a, "sugestao", "claude-opus-5-5", Uso{}, 0.004); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO ia_uso (usuario_id, operacao, modelo, custo_usd, em) VALUES ($1, 'chat', 'x', 5, now() - interval '40 days')`, a); err != nil {
		t.Fatal(err)
	}
	total, err := r.CustoDoMes(ctx, time.Now())
	if err != nil || total < 0.0099 || total > 0.0101 {
		t.Fatalf("custo: %v %v", total, err)
	}
}
