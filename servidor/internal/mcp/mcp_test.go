package mcp

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/calendario"
	"github.com/turos22/Dion/servidor/internal/ia"
	"github.com/turos22/Dion/servidor/internal/limite"
	"github.com/turos22/Dion/servidor/internal/rotinas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
	"github.com/turos22/Dion/servidor/internal/testebanco"
	"github.com/turos22/Dion/servidor/internal/tokens"
)

type ambiente struct {
	srv  *httptest.Server
	tok  *tokens.Repositorio
	cad  *cadastros.Repositorio
	tar  *tarefas.Servico
	novo func(email string) uuid.UUID
}

func novoAmbiente(t *testing.T, maxPorMinuto int) *ambiente {
	t.Helper()
	pool := testebanco.Novo(t)
	cad := cadastros.NovoRepositorio(pool)
	tar := tarefas.NovoServico(pool, cad, time.Now)
	rot := rotinas.NovoRepositorio(pool)
	ferr := ia.NovasFerramentas(pool, cad, calendario.NovaConsulta(pool, tar, time.Now), rot, ia.NovoRepositorio(pool))
	tok := tokens.NovoRepositorio(pool, time.Now)
	h := Handler(Dependencias{Pool: pool, Tokens: tok, Ferramentas: ferr, Tarefas: tar, Cadastros: cad,
		Limite: limite.Novo(maxPorMinuto, time.Minute, time.Now)})
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)
	return &ambiente{srv: srv, tok: tok, cad: cad, tar: tar, novo: func(email string) uuid.UUID {
		var id uuid.UUID
		if err := pool.QueryRow(context.Background(), `INSERT INTO usuarios (nome, email) VALUES ('U', $1) RETURNING id`, email).Scan(&id); err != nil {
			t.Fatal(err)
		}
		return id
	}}
}

type comToken struct {
	token string
	base  http.RoundTripper
}

func (c comToken) RoundTrip(r *http.Request) (*http.Response, error) {
	r = r.Clone(r.Context())
	r.Header.Set("Authorization", "Bearer "+c.token)
	return c.base.RoundTrip(r)
}

func (a *ambiente) conectar(t *testing.T, token string) (*sdk.ClientSession, error) {
	t.Helper()
	cli := sdk.NewClient(&sdk.Implementation{Name: "teste", Version: "1"}, nil)
	tr := &sdk.StreamableClientTransport{Endpoint: a.srv.URL, MaxRetries: -1,
		HTTPClient: &http.Client{Transport: comToken{token: token, base: http.DefaultTransport}}}
	s, err := cli.Connect(context.Background(), tr, nil)
	if err == nil {
		t.Cleanup(func() { _ = s.Close() })
	}
	return s, err
}

func textoDe(t *testing.T, r *sdk.CallToolResult) string {
	t.Helper()
	if len(r.Content) == 0 {
		t.Fatal("resultado sem conteúdo")
	}
	tc, ok := r.Content[0].(*sdk.TextContent)
	if !ok {
		t.Fatalf("conteúdo não é texto: %T", r.Content[0])
	}
	return tc.Text
}

func TestFerramentasECriarTarefa(t *testing.T) {
	a := novoAmbiente(t, 60)
	ctx := context.Background()
	u := a.novo("ana@exemplo.com")
	s, err := a.cad.CriarSetor(ctx, u, "Faculdade", "FAC", nil, nil)
	if err != nil {
		t.Fatal(err)
	}
	_, segredo, err := a.tok.Criar(ctx, u, "James")
	if err != nil {
		t.Fatal(err)
	}
	sess, err := a.conectar(t, segredo)
	if err != nil {
		t.Fatal(err)
	}
	l, err := sess.ListTools(ctx, nil)
	if err != nil {
		t.Fatal(err)
	}
	var nomes []string
	for _, f := range l.Tools {
		nomes = append(nomes, f.Name)
	}
	slices.Sort(nomes)
	if want := []string{"agenda_do_dia", "buscar_tarefas", "criar_tarefa", "listar_areas", "listar_rotinas"}; !slices.Equal(nomes, want) {
		t.Fatalf("ferramentas: %v", nomes)
	}

	r, err := sess.CallTool(ctx, &sdk.CallToolParams{Name: "criar_tarefa", Arguments: map[string]any{"nome": "Revisar Cálculo", "area": "faculdade", "data": "2026-12-30"}})
	if err != nil || r.IsError {
		t.Fatalf("criar_tarefa: %+v %v", r, err)
	}
	var criada struct{ ID, Codigo string }
	if err := json.Unmarshal([]byte(textoDe(t, r)), &criada); err != nil {
		t.Fatal(err)
	}
	tarefa, err := a.tar.Obter(ctx, u, uuid.MustParse(criada.ID))
	if err != nil || tarefa.SetorID != s.ID || tarefa.OrigemID == nil {
		t.Fatalf("tarefa gravada: %+v %v", tarefa, err)
	}
	origens, _ := a.cad.ListarOrigens(ctx, u)
	if len(origens) != 1 || origens[0].Nome != "MCP" || origens[0].ID != *tarefa.OrigemID {
		t.Fatalf("origem MCP: %+v", origens)
	}
	// Segunda criação reaproveita a origem.
	if r, err := sess.CallTool(ctx, &sdk.CallToolParams{Name: "criar_tarefa", Arguments: map[string]any{"nome": "Outra", "area": "Faculdade"}}); err != nil || r.IsError {
		t.Fatalf("segunda: %+v %v", r, err)
	}
	if o, _ := a.cad.ListarOrigens(ctx, u); len(o) != 1 {
		t.Fatalf("origens: %+v", o)
	}

	r, err = sess.CallTool(ctx, &sdk.CallToolParams{Name: "criar_tarefa", Arguments: map[string]any{"nome": "X", "area": "Nada"}})
	if err != nil || !r.IsError {
		t.Fatalf("área inválida deveria dar isError: %+v %v", r, err)
	}
	r, err = sess.CallTool(ctx, &sdk.CallToolParams{Name: "buscar_tarefas", Arguments: map[string]any{"texto": "Cálculo"}})
	if err != nil || r.IsError || !strings.Contains(textoDe(t, r), "Revisar Cálculo") {
		t.Fatalf("buscar: %+v %v", r, err)
	}
}

func TestTokenRevogadoEIsolamento(t *testing.T) {
	a := novoAmbiente(t, 60)
	ctx := context.Background()
	ana := a.novo("ana@exemplo.com")
	bia := a.novo("bia@exemplo.com")
	if _, err := a.cad.CriarSetor(ctx, ana, "Segredo da Ana", "ANA", nil, nil); err != nil {
		t.Fatal(err)
	}
	_, tokBia, _ := a.tok.Criar(ctx, bia, "Bia")
	sess, err := a.conectar(t, tokBia)
	if err != nil {
		t.Fatal(err)
	}
	r, err := sess.CallTool(ctx, &sdk.CallToolParams{Name: "listar_areas", Arguments: map[string]any{}})
	if err != nil || strings.Contains(textoDe(t, r), "Ana") {
		t.Fatalf("isolamento: %+v %v", r, err)
	}
	r, err = sess.CallTool(ctx, &sdk.CallToolParams{Name: "criar_tarefa", Arguments: map[string]any{"nome": "x", "area": "Segredo da Ana"}})
	if err != nil || !r.IsError {
		t.Fatalf("criar em área alheia: %+v %v", r, err)
	}

	tk, tokAna, _ := a.tok.Criar(ctx, ana, "Ana")
	if err := a.tok.Revogar(ctx, ana, tk.ID); err != nil {
		t.Fatal(err)
	}
	for _, token := range []string{tokAna, "", "dion_pat_inventado"} {
		req, _ := http.NewRequest(http.MethodPost, a.srv.URL, strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25"}}`))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/event-stream")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized {
			t.Fatalf("token %q: status %d", token, resp.StatusCode)
		}
	}
	if _, err := a.conectar(t, tokAna); err == nil {
		t.Fatal("cliente com token revogado conectou")
	}
}

func TestLimiteDeTaxa(t *testing.T) {
	a := novoAmbiente(t, 10)
	ctx := context.Background()
	u := a.novo("ana@exemplo.com")
	_, segredo, _ := a.tok.Criar(ctx, u, "James")
	sess, err := a.conectar(t, segredo)
	if err != nil {
		t.Fatal(err)
	}
	var ultimo error
	chamadas := 0
	for range 12 {
		if _, ultimo = sess.CallTool(ctx, &sdk.CallToolParams{Name: "listar_areas", Arguments: map[string]any{}}); ultimo != nil {
			break
		}
		chamadas++
	}
	if ultimo == nil || !strings.Contains(ultimo.Error(), "Too Many Requests") || chamadas == 0 || chamadas >= 10 {
		t.Fatalf("esperava 429 depois de algumas chamadas; %d chamadas, erro %v", chamadas, ultimo)
	}
	// Outro token do mesmo usuário tem a sua própria janela.
	_, outro, _ := a.tok.Criar(ctx, u, "Outro")
	if _, err := a.conectar(t, outro); err != nil {
		t.Fatalf("outro token: %v", err)
	}
}
