package http

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/agenda"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/calendario"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/ia"
	"github.com/turos22/Dion/servidor/internal/rotinas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
	"github.com/turos22/Dion/servidor/internal/tokens"
)

const prefixoAPI = "/api/v1"

type Dependencias struct {
	Contas     *contas.Servico
	Google     contas.VerificadorIDToken
	Cadastros  *cadastros.Repositorio
	Tarefas    *tarefas.Servico
	Calendario *calendario.Consulta
	Rotinas    *rotinas.Repositorio
	Pool       *pgxpool.Pool
	Integracao *agenda.Integracao
	Cutucar    func(uuid.UUID)
	// Chat é nil quando ANTHROPIC_API_KEY não está configurada: endpoints de IA respondem 503.
	Chat     *ia.Chat
	Sugestor *ia.Sugestor
	// Recomendador é nil sem IA: GET /recomendacoes/hoje devolve lista vazia.
	Recomendador *ia.Recomendador
	Tokens       *tokens.Repositorio
	// MCP atende /mcp (token pessoal, fora de /api/v1 e do fallback de SPA); nil desliga.
	MCP http.Handler

	AtrasDeProxy      bool
	OrigensPermitidas []string
	WebDir            string
}

type servidor struct {
	d Dependencias
}

var _ StrictServerInterface = (*servidor)(nil)

func Montar(d Dependencias) http.Handler {
	srv := &servidor{d: d}
	estrito := NewStrictHandlerWithOptions(srv, nil, StrictHTTPServerOptions{
		RequestErrorHandlerFunc:  erroDeRequisicao,
		ResponseErrorHandlerFunc: escreverErro,
	})
	rotas := HandlerWithOptions(estrito, StdHTTPServerOptions{
		BaseURL:          prefixoAPI,
		ErrorHandlerFunc: erroDeRequisicao,
	})
	api := cors(d.OrigensPermitidas, borda(d.Contas, d.AtrasDeProxy, cutucao(d.Cutucar, idempotencia(d.Pool, presenca(srv.mensagensChat(rotas))))))
	var raiz http.Handler = api
	if d.WebDir != "" {
		raiz = estatico(d.WebDir, api)
	}
	if d.MCP == nil {
		return raiz
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == caminhoMCP {
			d.MCP.ServeHTTP(w, r)
			return
		}
		raiz.ServeHTTP(w, r)
	})
}

const caminhoMCP = "/mcp"

func (s *servidor) Saude(context.Context, SaudeRequestObject) (SaudeResponseObject, error) {
	return Saude200JSONResponse{Status: "ok"}, nil
}

type chavePresenca struct{}

func campoPresente(ctx context.Context, campo string) bool {
	m, _ := ctx.Value(chavePresenca{}).(map[string]json.RawMessage)
	_, ok := m[campo]
	return ok
}

// presenca guarda as chaves de topo do corpo de um PATCH, para distinguir campo ausente de null.
func presenca(proximo http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPatch || r.Body == nil {
			proximo.ServeHTTP(w, r)
			return
		}
		corpo, err := io.ReadAll(r.Body)
		if err != nil {
			escreverErro(w, r, fmt.Errorf("%w: corpo ilegível", errValidacao))
			return
		}
		r.Body = io.NopCloser(bytes.NewReader(corpo))
		var m map[string]json.RawMessage
		_ = json.Unmarshal(corpo, &m)
		proximo.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), chavePresenca{}, m)))
	})
}
