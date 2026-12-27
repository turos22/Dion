package ia

import (
	"context"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrNaoEncontrado     = errors.New("conversa ou proposta não encontrada")
	ErrPropostaResolvida = errors.New("a proposta já foi resolvida")
)

const maxConversas = 20

type Conversa struct {
	ID                   uuid.UUID
	Titulo               string
	CriadaEm, AlteradaEm time.Time
}

type Mensagem struct {
	ID       int64
	Papel    string
	Conteudo json.RawMessage
	CriadaEm time.Time
}

// DadosProposta é a tarefa sugerida pela IA; só vira tarefa quando o usuário confirma.
type DadosProposta struct {
	Nome       string    `json:"nome"`
	SetorID    uuid.UUID `json:"setor_id"`
	SetorNome  string    `json:"setor_nome"`
	Data       string    `json:"data,omitempty"`
	Hora       string    `json:"hora,omitempty"`
	Prioridade string    `json:"prioridade,omitempty"`
	Descricao  string    `json:"descricao,omitempty"`
}

type Proposta struct {
	ID         uuid.UUID
	ConversaID uuid.UUID
	Dados      DadosProposta
	Estado     string
	TarefaID   *uuid.UUID
	CriadaEm   time.Time
}

type Repositorio struct {
	pool *pgxpool.Pool
}

func NovoRepositorio(pool *pgxpool.Pool) *Repositorio {
	return &Repositorio{pool: pool}
}

func naoEncontrado(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNaoEncontrado
	}
	return err
}

func (r *Repositorio) CriarConversa(ctx context.Context, usuarioID uuid.UUID) (Conversa, error) {
	var c Conversa
	err := r.pool.QueryRow(ctx, `INSERT INTO chat_conversas (usuario_id) VALUES ($1)
		RETURNING id, titulo, criada_em, alterada_em`, usuarioID).Scan(&c.ID, &c.Titulo, &c.CriadaEm, &c.AlteradaEm)
	return c, err
}

func (r *Repositorio) ListarConversas(ctx context.Context, usuarioID uuid.UUID) ([]Conversa, error) {
	linhas, err := r.pool.Query(ctx, `SELECT id, titulo, criada_em, alterada_em FROM chat_conversas
		WHERE usuario_id = $1 ORDER BY alterada_em DESC, criada_em DESC, id DESC LIMIT $2`, usuarioID, maxConversas)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(linhas, func(l pgx.CollectableRow) (Conversa, error) {
		var c Conversa
		err := l.Scan(&c.ID, &c.Titulo, &c.CriadaEm, &c.AlteradaEm)
		return c, err
	})
}

func (r *Repositorio) ObterConversa(ctx context.Context, usuarioID, id uuid.UUID) (Conversa, error) {
	var c Conversa
	err := r.pool.QueryRow(ctx, `SELECT id, titulo, criada_em, alterada_em FROM chat_conversas
		WHERE usuario_id = $1 AND id = $2`, usuarioID, id).Scan(&c.ID, &c.Titulo, &c.CriadaEm, &c.AlteradaEm)
	return c, naoEncontrado(err)
}

func (r *Repositorio) DefinirTitulo(ctx context.Context, usuarioID, id uuid.UUID, titulo string) error {
	tag, err := r.pool.Exec(ctx, `UPDATE chat_conversas SET titulo = $3 WHERE usuario_id = $1 AND id = $2`, usuarioID, id, titulo)
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNaoEncontrado
	}
	return err
}

func (r *Repositorio) Mensagens(ctx context.Context, usuarioID, conversaID uuid.UUID) ([]Mensagem, error) {
	if _, err := r.ObterConversa(ctx, usuarioID, conversaID); err != nil {
		return nil, err
	}
	linhas, err := r.pool.Query(ctx, `SELECT id, papel, conteudo::text, criada_em FROM chat_mensagens
		WHERE conversa_id = $1 ORDER BY id`, conversaID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(linhas, func(l pgx.CollectableRow) (Mensagem, error) {
		var m Mensagem
		var bruto string
		err := l.Scan(&m.ID, &m.Papel, &bruto, &m.CriadaEm)
		m.Conteudo = json.RawMessage(bruto)
		return m, err
	})
}

// AcrescentarMensagem só insere: o histórico nunca é reescrito.
func (r *Repositorio) AcrescentarMensagem(ctx context.Context, usuarioID, conversaID uuid.UUID, papel string, conteudo json.RawMessage) error {
	tag, err := r.pool.Exec(ctx, `WITH c AS (
			UPDATE chat_conversas SET alterada_em = now() WHERE usuario_id = $1 AND id = $2 RETURNING id
		) INSERT INTO chat_mensagens (conversa_id, papel, conteudo) SELECT id, $3, $4::text::json FROM c`,
		usuarioID, conversaID, papel, string(conteudo))
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNaoEncontrado
	}
	return err
}

func lerProposta(l pgx.Row) (Proposta, error) {
	var p Proposta
	var dados []byte
	if err := l.Scan(&p.ID, &p.ConversaID, &dados, &p.Estado, &p.TarefaID, &p.CriadaEm); err != nil {
		return p, naoEncontrado(err)
	}
	return p, json.Unmarshal(dados, &p.Dados)
}

const colunasProposta = `id, conversa_id, dados, estado, tarefa_id, criada_em`

func (r *Repositorio) CriarProposta(ctx context.Context, usuarioID, conversaID uuid.UUID, d DadosProposta) (Proposta, error) {
	dados, err := json.Marshal(d)
	if err != nil {
		return Proposta{}, err
	}
	return lerProposta(r.pool.QueryRow(ctx, `INSERT INTO chat_propostas (usuario_id, conversa_id, dados)
		SELECT $1, id, $3 FROM chat_conversas WHERE usuario_id = $1 AND id = $2
		RETURNING `+colunasProposta, usuarioID, conversaID, dados))
}

func (r *Repositorio) ObterProposta(ctx context.Context, usuarioID, id uuid.UUID) (Proposta, error) {
	return lerProposta(r.pool.QueryRow(ctx, `SELECT `+colunasProposta+` FROM chat_propostas
		WHERE usuario_id = $1 AND id = $2`, usuarioID, id))
}

// ResolverProposta só muda uma proposta pendente; a segunda tentativa recebe ErrPropostaResolvida.
func (r *Repositorio) ResolverProposta(ctx context.Context, usuarioID, id uuid.UUID, estado string, tarefaID *uuid.UUID) error {
	tag, err := r.pool.Exec(ctx, `UPDATE chat_propostas SET estado = $3, tarefa_id = $4
		WHERE usuario_id = $1 AND id = $2 AND estado = 'pendente'`, usuarioID, id, estado, tarefaID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		if _, err := r.ObterProposta(ctx, usuarioID, id); err != nil {
			return err
		}
		return ErrPropostaResolvida
	}
	return nil
}

func (r *Repositorio) PropostasDaConversa(ctx context.Context, usuarioID, conversaID uuid.UUID) ([]Proposta, error) {
	linhas, err := r.pool.Query(ctx, `SELECT `+colunasProposta+` FROM chat_propostas
		WHERE usuario_id = $1 AND conversa_id = $2 ORDER BY criada_em, id`, usuarioID, conversaID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(linhas, func(l pgx.CollectableRow) (Proposta, error) { return lerProposta(l) })
}

func (r *Repositorio) RegistrarUso(ctx context.Context, usuarioID uuid.UUID, operacao, modelo string, u Uso, custo float64) error {
	_, err := r.pool.Exec(ctx, `INSERT INTO ia_uso (usuario_id, operacao, modelo, tokens_entrada, tokens_saida,
		tokens_cache_leitura, tokens_cache_escrita, custo_usd) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
		usuarioID, operacao, modelo, u.Entrada, u.Saida, u.CacheLeitura, u.CacheEscrita, custo)
	return err
}

// CustoDoMes soma o custo estimado do mês (UTC) de agora, de todos os usuários: o teto é da conta da API.
func (r *Repositorio) CustoDoMes(ctx context.Context, agora time.Time) (float64, error) {
	u := agora.UTC()
	inicio := time.Date(u.Year(), u.Month(), 1, 0, 0, 0, 0, time.UTC)
	var total float64
	err := r.pool.QueryRow(ctx, `SELECT coalesce(sum(custo_usd), 0)::float8 FROM ia_uso WHERE em >= $1 AND em < $2`,
		inicio, inicio.AddDate(0, 1, 0)).Scan(&total)
	return total, err
}

// ConfirmarProposta reivindica a proposta pendente (só uma chamada concorrente passa), cria a tarefa
// com criar e grava o id. Se criar falhar, a proposta volta a pendente.
func (r *Repositorio) ConfirmarProposta(ctx context.Context, usuarioID, id uuid.UUID, criar func(DadosProposta) (uuid.UUID, error)) (Proposta, error) {
	if err := r.ResolverProposta(ctx, usuarioID, id, "criada", nil); err != nil {
		return Proposta{}, err
	}
	p, err := r.ObterProposta(ctx, usuarioID, id)
	if err != nil {
		return Proposta{}, err
	}
	tarefaID, err := criar(p.Dados)
	if err != nil {
		if _, e := r.pool.Exec(ctx, `UPDATE chat_propostas SET estado = 'pendente' WHERE usuario_id = $1 AND id = $2`, usuarioID, id); e != nil {
			return Proposta{}, errors.Join(err, e)
		}
		return Proposta{}, err
	}
	if _, err := r.pool.Exec(ctx, `UPDATE chat_propostas SET tarefa_id = $3 WHERE usuario_id = $1 AND id = $2`, usuarioID, id, tarefaID); err != nil {
		return Proposta{}, err
	}
	p.TarefaID = &tarefaID
	return p, nil
}
