// Pacote mcp expõe as tarefas do usuário a agentes MCP (Streamable HTTP, token pessoal).
package mcp

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/modelcontextprotocol/go-sdk/auth"
	sdk "github.com/modelcontextprotocol/go-sdk/mcp"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/ia"
	"github.com/turos22/Dion/servidor/internal/limite"
	"github.com/turos22/Dion/servidor/internal/tarefas"
	"github.com/turos22/Dion/servidor/internal/tokens"
)

// NomeOrigem é a origem gravada nas tarefas criadas pelo MCP.
const NomeOrigem = "MCP"

type Dependencias struct {
	Pool        *pgxpool.Pool
	Tokens      *tokens.Repositorio
	Ferramentas *ia.Ferramentas
	Tarefas     *tarefas.Servico
	Cadastros   *cadastros.Repositorio
	// Limite conta requisições por token (60 por minuto em produção).
	Limite *limite.Limitador
}

var consultas = []string{"listar_areas", "buscar_tarefas", "agenda_do_dia", "listar_rotinas"}

// esquemaMCP afrouxa o esquema strict do Chat: só os campos que não aceitam null ficam obrigatórios.
func esquemaMCP(e map[string]any) map[string]any {
	props, _ := e["properties"].(map[string]any)
	req := []string{}
	for k, v := range props {
		m, _ := v.(map[string]any)
		if tipos, ok := m["type"].([]string); ok && slices.Contains(tipos, "null") {
			continue
		}
		req = append(req, k)
	}
	slices.Sort(req)
	return map[string]any{"type": "object", "properties": props, "required": req, "additionalProperties": false}
}

const chaveTokenID = "token_id"

func usuarioDe(req *sdk.CallToolRequest) (uuid.UUID, error) {
	if req.Extra == nil || req.Extra.TokenInfo == nil {
		return uuid.Nil, errors.New("requisição sem token")
	}
	return uuid.Parse(req.Extra.TokenInfo.UserID)
}

func resultado(texto string, erro bool) *sdk.CallToolResult {
	return &sdk.CallToolResult{Content: []sdk.Content{&sdk.TextContent{Text: texto}}, IsError: erro}
}

func novoServidor(d Dependencias) *sdk.Server {
	s := sdk.NewServer(&sdk.Implementation{Name: "dion", Version: "1"}, &sdk.ServerOptions{
		Instructions: "Tarefas, áreas, agenda e rotinas do usuário no Dion. Datas em YYYY-MM-DD. " +
			"criar_tarefa grava direto; use listar_areas antes para escolher a área.",
	})
	defs := map[string]ia.Ferramenta{}
	for _, f := range d.Ferramentas.Definicoes() {
		defs[f.Nome] = f
	}
	for _, nome := range consultas {
		f := defs[nome]
		s.AddTool(&sdk.Tool{Name: f.Nome, Description: f.Descricao, InputSchema: esquemaMCP(f.Esquema)},
			func(ctx context.Context, req *sdk.CallToolRequest) (*sdk.CallToolResult, error) {
				u, err := usuarioDe(req)
				if err != nil {
					return nil, err
				}
				r, err := d.Ferramentas.Consultar(ctx, u, nome, req.Params.Arguments)
				if err != nil {
					slog.Error("ferramenta MCP", "ferramenta", nome, "erro", err)
					return nil, errors.New("falha interna")
				}
				return resultado(r.Texto, r.Erro), nil
			})
	}
	p := defs["propor_tarefa"]
	s.AddTool(&sdk.Tool{Name: "criar_tarefa", Description: "Cria uma tarefa do usuário (grava direto, com a origem MCP). " +
		"Só data → dia inteiro; data e hora → começa naquele horário. Use listar_areas antes para escolher a área.",
		InputSchema: esquemaMCP(p.Esquema)},
		func(ctx context.Context, req *sdk.CallToolRequest) (*sdk.CallToolResult, error) {
			u, err := usuarioDe(req)
			if err != nil {
				return nil, err
			}
			out, err := criarTarefa(ctx, d, u, req.Params.Arguments)
			if ia.ErroDeEntrada(err) || errors.Is(err, tarefas.ErrValidacao) || errors.Is(err, tarefas.ErrSetorArquivado) {
				return resultado(err.Error(), true), nil
			}
			if err != nil {
				slog.Error("criar_tarefa MCP", "erro", err)
				return nil, errors.New("falha interna")
			}
			b, _ := json.Marshal(out)
			return resultado(string(b), false), nil
		})
	return s
}

func criarTarefa(ctx context.Context, d Dependencias, u uuid.UUID, entrada json.RawMessage) (map[string]any, error) {
	dados, err := d.Ferramentas.DadosDaTarefa(ctx, u, entrada)
	if err != nil {
		return nil, err
	}
	loc, err := contas.Fuso(ctx, d.Pool, u)
	if err != nil {
		return nil, err
	}
	e, err := ia.EntradaDeDados(dados, loc)
	if err != nil {
		return nil, err
	}
	origem, err := origemMCP(ctx, d.Cadastros, u)
	if err != nil {
		return nil, err
	}
	e.OrigemID = &origem
	t, err := d.Tarefas.Criar(ctx, u, e)
	if err != nil {
		return nil, err
	}
	return map[string]any{"id": t.ID, "codigo": t.Codigo, "nome": t.Nome, "area": dados.SetorNome}, nil
}

// origemMCP acha (ou cria) a origem "MCP" do usuário.
func origemMCP(ctx context.Context, cad *cadastros.Repositorio, u uuid.UUID) (uuid.UUID, error) {
	for tentativa := 0; tentativa < 2; tentativa++ {
		l, err := cad.ListarOrigens(ctx, u)
		if err != nil {
			return uuid.Nil, err
		}
		for _, o := range l {
			if strings.EqualFold(o.Nome, NomeOrigem) {
				return o.ID, nil
			}
		}
		o, err := cad.CriarOrigem(ctx, u, NomeOrigem)
		if err == nil {
			return o.ID, nil
		}
		if !errors.Is(err, cadastros.ErrDuplicado) {
			return uuid.Nil, err
		}
	}
	return uuid.Nil, fmt.Errorf("origem %s não encontrada", NomeOrigem)
}

// Handler é o endpoint MCP: autentica o token pessoal, limita a taxa e atende o Streamable HTTP.
func Handler(d Dependencias) http.Handler {
	servidor := novoServidor(d)
	streamable := sdk.NewStreamableHTTPHandler(func(*http.Request) *sdk.Server { return servidor }, nil)
	verificar := func(ctx context.Context, token string, _ *http.Request) (*auth.TokenInfo, error) {
		u, id, err := d.Tokens.Autenticar(ctx, token)
		if errors.Is(err, tokens.ErrInvalido) {
			return nil, fmt.Errorf("%w: %v", auth.ErrInvalidToken, err)
		}
		if err != nil {
			return nil, err
		}
		// O token não expira (só é revogado); a validade curta força a checagem a cada requisição.
		return &auth.TokenInfo{UserID: u.String(), Expiration: time.Now().Add(time.Hour),
			Extra: map[string]any{chaveTokenID: id.String()}}, nil
	}
	limitar := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		info := auth.TokenInfoFromContext(r.Context())
		id, _ := info.Extra[chaveTokenID].(string)
		if !d.Limite.Permitir("mcp:" + id) {
			w.Header().Set("Retry-After", "60")
			http.Error(w, "muitas requisições", http.StatusTooManyRequests)
			return
		}
		streamable.ServeHTTP(w, r)
	})
	return auth.RequireBearerToken(verificar, nil)(limitar)
}
