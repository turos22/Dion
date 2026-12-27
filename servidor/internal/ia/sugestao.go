package ia

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/tarefas"
)

var ErrRecusa = errors.New("a IA recusou o pedido")

// Reflexao é o rascunho de Motivo/Como/Porque; nada é gravado.
type Reflexao struct {
	Motivo string `json:"motivo"`
	Como   string `json:"como"`
	Porque string `json:"porque"`
}

var esquemaReflexao = map[string]any{
	"type": "object",
	"properties": map[string]any{
		"motivo": map[string]any{"type": "string", "description": "Por que a tarefa existe (o que a motivou)."},
		"como":   map[string]any{"type": "string", "description": "Como fazer: passos curtos e concretos."},
		"porque": map[string]any{"type": "string", "description": "Para quê: o resultado ou o ganho esperado."},
	},
	"required":             []string{"como", "motivo", "porque"},
	"additionalProperties": false,
}

type Sugestor struct {
	pool    *pgxpool.Pool
	repo    *Repositorio
	prov    Provedor
	tarefas *tarefas.Servico
	teto    float64
	agora   func() time.Time
}

func NovoSugestor(pool *pgxpool.Pool, repo *Repositorio, prov Provedor, tar *tarefas.Servico, tetoUSD float64, agora func() time.Time) *Sugestor {
	return &Sugestor{pool: pool, repo: repo, prov: prov, tarefas: tar, teto: tetoUSD, agora: agora}
}

const sistemaSugestao = `Você ajuda a preencher a reflexão de uma tarefa no Dion, um app pessoal de tarefas.
Escreva em português do Brasil, na primeira pessoa, frases curtas (até 2 frases por campo).
Motivo: o que motivou a tarefa. Como: passos concretos. Porque: o ganho esperado.
Se um campo já estiver preenchido, mantenha o sentido dele. Não invente fatos que não estejam nos dados.`

func (s *Sugestor) Sugerir(ctx context.Context, usuarioID, tarefaID uuid.UUID) (Reflexao, error) {
	t, err := s.tarefas.Obter(ctx, usuarioID, tarefaID)
	if err != nil {
		return Reflexao{}, err
	}
	total, err := s.repo.CustoDoMes(ctx, s.agora())
	if err != nil {
		return Reflexao{}, err
	}
	if total >= s.teto {
		return Reflexao{}, ErrTeto
	}
	var b strings.Builder
	fmt.Fprintf(&b, "Tarefa: %s\n", t.Nome)
	if t.Descricao != "" {
		fmt.Fprintf(&b, "Descrição: %s\n", t.Descricao)
	}
	for _, m := range t.Metas {
		fmt.Fprintf(&b, "Meta: %s\n", m.Texto)
	}
	fmt.Fprintf(&b, "Motivo atual: %s\nComo atual: %s\nPorque atual: %s\n", t.Motivo, t.Como, t.Porque)
	r, err := s.prov.Gerar(ctx, Pedido{Sistema: sistemaSugestao, Mensagens: []json.RawMessage{MensagemUsuario(b.String())},
		Formato: esquemaReflexao, MaxTokens: 2000}, nil)
	if err != nil {
		return Reflexao{}, err
	}
	modelo := r.Modelo
	if modelo == "" {
		modelo = ModeloPadrao
	}
	_ = s.repo.RegistrarUso(ctx, usuarioID, operacaoSugest, modelo, r.Uso, Custo(r.Uso))
	if r.Parada == ParadaRecusa {
		return Reflexao{}, ErrRecusa
	}
	var out Reflexao
	if err := json.Unmarshal([]byte(r.Texto), &out); err != nil {
		return Reflexao{}, fmt.Errorf("saída estruturada inválida: %w", err)
	}
	return out, nil
}
