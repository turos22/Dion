package ia

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/datas"
)

const (
	operacaoRecomendacoes = "recomendacoes"
	maxRecomendacoes      = 3
	maxTituloRecomendacao = 80
	maxMotivoRecomendacao = 160
	maxTokensRecomendacao = 4000
	// HoraRecomendacoes é a hora local a partir da qual o job gera as recomendações do dia.
	HoraRecomendacoes = 5
)

type Recomendacao struct {
	ID             uuid.UUID
	Ordem          int
	Titulo, Motivo string
	TarefaID       *uuid.UUID
}

var esquemaRecomendacoes = map[string]any{
	"type": "object",
	"properties": map[string]any{
		"recomendacoes": map[string]any{
			"type":        "array",
			"description": "De 0 a 3 recomendações, da mais importante para a menos.",
			"items": map[string]any{
				"type": "object",
				"properties": map[string]any{
					"titulo": map[string]any{"type": "string", "description": "Ação curta, até 80 caracteres. Ex.: Revisar Cálculo — prova na sexta."},
					"motivo": map[string]any{"type": "string", "description": "Por que hoje, até 160 caracteres."},
					"codigo": map[string]any{"type": []string{"string", "null"}, "description": "Código da tarefa relacionada, se houver."},
				},
				"required":             []string{"codigo", "motivo", "titulo"},
				"additionalProperties": false,
			},
		},
	},
	"required":             []string{"recomendacoes"},
	"additionalProperties": false,
}

// Recomendador gera até 3 sugestões curtas para o dia; falhas deixam o dia vazio, sem erro para o usuário.
type Recomendador struct {
	pool  *pgxpool.Pool
	repo  *Repositorio
	prov  Provedor
	ferr  *Ferramentas
	teto  float64
	agora func() time.Time
}

func NovoRecomendador(pool *pgxpool.Pool, repo *Repositorio, prov Provedor, ferr *Ferramentas, tetoUSD float64, agora func() time.Time) *Recomendador {
	return &Recomendador{pool: pool, repo: repo, prov: prov, ferr: ferr, teto: tetoUSD, agora: agora}
}

// Hoje devolve as recomendações não dispensadas de hoje, gerando-as na hora se o dia ainda não foi gerado.
func (r *Recomendador) Hoje(ctx context.Context, usuarioID uuid.UUID) ([]Recomendacao, error) {
	loc, err := contas.Fuso(ctx, r.pool, usuarioID)
	if err != nil {
		return nil, err
	}
	dia := datas.DeInstante(r.agora(), loc)
	if err := r.garantir(ctx, usuarioID, dia, loc); err != nil {
		return nil, err
	}
	return r.Listar(ctx, usuarioID, dia)
}

func (r *Recomendador) Listar(ctx context.Context, usuarioID uuid.UUID, dia datas.Data) ([]Recomendacao, error) {
	linhas, err := r.pool.Query(ctx, `SELECT id, ordem, titulo, motivo, tarefa_id FROM ia_recomendacoes
		WHERE usuario_id = $1 AND data = $2::date AND dispensada_em IS NULL ORDER BY ordem`, usuarioID, dia.String())
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(linhas, func(l pgx.CollectableRow) (Recomendacao, error) {
		var x Recomendacao
		err := l.Scan(&x.ID, &x.Ordem, &x.Titulo, &x.Motivo, &x.TarefaID)
		return x, err
	})
}

func (r *Recomendador) Dispensar(ctx context.Context, usuarioID, id uuid.UUID) error {
	tag, err := r.pool.Exec(ctx, `UPDATE ia_recomendacoes SET dispensada_em = coalesce(dispensada_em, $3)
		WHERE usuario_id = $1 AND id = $2`, usuarioID, id, r.agora())
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNaoEncontrado
	}
	return err
}

// garantir reivindica o dia (uma vez só) e gera; erros da geração são só registrados em log.
func (r *Recomendador) garantir(ctx context.Context, usuarioID uuid.UUID, dia datas.Data, loc *time.Location) error {
	tag, err := r.pool.Exec(ctx, `INSERT INTO ia_recomendacoes_dias (usuario_id, data) VALUES ($1, $2::date)
		ON CONFLICT DO NOTHING`, usuarioID, dia.String())
	if err != nil || tag.RowsAffected() == 0 {
		return err
	}
	if err := r.gerar(ctx, usuarioID, dia, loc); err != nil && !errors.Is(err, ErrTeto) {
		slog.Error("recomendações do dia", "erro", err)
	}
	return nil
}

func cortar(s string, max int) string {
	s = strings.Join(strings.Fields(s), " ")
	r := []rune(s)
	if len(r) <= max {
		return s
	}
	return strings.TrimSpace(string(r[:max-1])) + "…"
}

func (r *Recomendador) sistema(dia datas.Data, loc *time.Location) string {
	return fmt.Sprintf(`Você prepara as sugestões do dia no Dion, um app pessoal de tarefas em árvore, áreas e rotinas.
Hoje é %s (%s), fuso %s. Consulte a agenda de hoje e dos próximos dias, as tarefas abertas e as rotinas.
Sugira no máximo 3 ações concretas para hoje, em português do Brasil: título curto (até 80 caracteres, como
"Revisar Cálculo — prova na sexta") e motivo (até 160). Informe o código da tarefa relacionada quando houver.
Não invente tarefas, datas nem códigos. Sem nada útil a sugerir, devolva a lista vazia.`, dia, diasSemana[dia.DiaDaSemana()], loc)
}

func (r *Recomendador) gerar(ctx context.Context, usuarioID uuid.UUID, dia datas.Data, loc *time.Location) error {
	historico := []json.RawMessage{MensagemUsuario("Quais são as sugestões para hoje?")}
	sistema := r.sistema(dia, loc)
	for volta := 0; volta < maxVoltas; volta++ {
		total, err := r.repo.CustoDoMes(ctx, r.agora())
		if err != nil {
			return err
		}
		if total >= r.teto {
			return ErrTeto
		}
		resp, err := r.prov.Gerar(ctx, Pedido{Sistema: sistema, Mensagens: historico, Ferramentas: r.ferr.DefinicoesConsulta(),
			Formato: esquemaRecomendacoes, MaxTokens: maxTokensRecomendacao}, nil)
		if err != nil {
			return err
		}
		modelo := resp.Modelo
		if modelo == "" {
			modelo = ModeloPadrao
		}
		if err := r.repo.RegistrarUso(ctx, usuarioID, operacaoRecomendacoes, modelo, resp.Uso, Custo(resp.Uso)); err != nil {
			slog.Error("registrar uso da IA", "erro", err)
		}
		if resp.Parada == ParadaRecusa {
			return ErrRecusa
		}
		if resp.Parada != ParadaFerramenta || len(resp.Chamadas) == 0 {
			return r.gravar(ctx, usuarioID, dia, resp.Texto)
		}
		historico = append(historico, resp.Conteudo)
		resultados := make([]ResultadoFerramenta, 0, len(resp.Chamadas))
		for _, ch := range resp.Chamadas {
			res, err := r.ferr.Consultar(ctx, usuarioID, ch.Nome, ch.Entrada)
			if err != nil {
				slog.Error("ferramenta da IA", "ferramenta", ch.Nome, "erro", err)
				res = Resultado{Texto: "falha interna ao executar a ferramenta", Erro: true}
			}
			resultados = append(resultados, ResultadoFerramenta{ID: ch.ID, Texto: res.Texto, Erro: res.Erro})
		}
		historico = append(historico, MensagemResultados(resultados))
	}
	return errors.New("recomendações: ferramentas demais")
}

func (r *Recomendador) gravar(ctx context.Context, usuarioID uuid.UUID, dia datas.Data, texto string) error {
	var out struct {
		Recomendacoes []struct {
			Titulo, Motivo string
			Codigo         *string
		}
	}
	if err := json.Unmarshal([]byte(texto), &out); err != nil {
		return fmt.Errorf("saída estruturada inválida: %w", err)
	}
	ordem := 0
	for _, x := range out.Recomendacoes {
		titulo := cortar(x.Titulo, maxTituloRecomendacao)
		if titulo == "" || ordem >= maxRecomendacoes {
			continue
		}
		var tarefaID *uuid.UUID
		if x.Codigo != nil && *x.Codigo != "" {
			var id uuid.UUID
			err := r.pool.QueryRow(ctx, `SELECT id FROM tarefas WHERE usuario_id = $1 AND codigo = $2`, usuarioID, strings.TrimSpace(*x.Codigo)).Scan(&id)
			if err == nil {
				tarefaID = &id
			} else if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
		}
		ordem++
		if _, err := r.pool.Exec(ctx, `INSERT INTO ia_recomendacoes (usuario_id, data, ordem, titulo, motivo, tarefa_id)
			VALUES ($1, $2::date, $3, $4, $5, $6)`, usuarioID, dia.String(), ordem, titulo, cortar(x.Motivo, maxMotivoRecomendacao), tarefaID); err != nil {
			return err
		}
	}
	return nil
}

// RodarPendentes gera as recomendações de quem já passou das 05:00 no próprio fuso e ainda não tem o dia gerado.
func (r *Recomendador) RodarPendentes(ctx context.Context) {
	linhas, err := r.pool.Query(ctx, `SELECT id, fuso FROM usuarios ORDER BY id`)
	if err != nil {
		slog.Error("recomendações: listar usuários", "erro", err)
		return
	}
	type usuario struct {
		id   uuid.UUID
		fuso string
	}
	us, err := pgx.CollectRows(linhas, func(l pgx.CollectableRow) (usuario, error) {
		var u usuario
		err := l.Scan(&u.id, &u.fuso)
		return u, err
	})
	if err != nil {
		slog.Error("recomendações: listar usuários", "erro", err)
		return
	}
	for _, u := range us {
		if ctx.Err() != nil {
			return
		}
		loc, err := time.LoadLocation(u.fuso)
		if err != nil {
			continue
		}
		local := r.agora().In(loc)
		if local.Hour() < HoraRecomendacoes {
			continue
		}
		if err := r.garantir(ctx, u.id, datas.DeInstante(local, loc), loc); err != nil {
			slog.Error("recomendações do dia", "erro", err)
		}
	}
}

// Rodar chama RodarPendentes a cada intervalo até ctx terminar.
func (r *Recomendador) Rodar(ctx context.Context, intervalo time.Duration) {
	t := time.NewTicker(intervalo)
	defer t.Stop()
	for {
		r.RodarPendentes(ctx)
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		}
	}
}
