// Pacote tokens guarda os tokens pessoais de acesso (usados pelo MCP).
package tokens

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Prefixo identifica um token pessoal do Dion.
const Prefixo = "dion_pat_"

var (
	ErrInvalido      = errors.New("token inválido ou revogado")
	ErrNaoEncontrado = errors.New("token não encontrado")
	ErrNomeInvalido  = errors.New("nome do token vazio ou longo demais")
)

const maxNome = 60

type Token struct {
	ID          uuid.UUID
	Nome        string
	CriadoEm    time.Time
	UltimoUsoEm *time.Time
}

type Repositorio struct {
	pool  *pgxpool.Pool
	agora func() time.Time
}

func NovoRepositorio(pool *pgxpool.Pool, agora func() time.Time) *Repositorio {
	return &Repositorio{pool: pool, agora: agora}
}

func resumo(segredo string) []byte {
	h := sha256.Sum256([]byte(segredo))
	return h[:]
}

// Criar devolve o token em claro uma única vez; o banco guarda só o hash.
func (r *Repositorio) Criar(ctx context.Context, usuarioID uuid.UUID, nome string) (Token, string, error) {
	nome = strings.TrimSpace(nome)
	if nome == "" || utf8.RuneCountInString(nome) > maxNome {
		return Token{}, "", ErrNomeInvalido
	}
	segredo := Prefixo + rand.Text() + rand.Text()
	var t Token
	err := r.pool.QueryRow(ctx, `INSERT INTO tokens_acesso (usuario_id, nome, hash, criado_em) VALUES ($1, $2, $3, $4)
		RETURNING id, nome, criado_em, ultimo_uso_em`, usuarioID, nome, resumo(segredo), r.agora()).
		Scan(&t.ID, &t.Nome, &t.CriadoEm, &t.UltimoUsoEm)
	if err != nil {
		return Token{}, "", err
	}
	return t, segredo, nil
}

// Listar devolve os tokens ativos (não revogados), os mais novos primeiro.
func (r *Repositorio) Listar(ctx context.Context, usuarioID uuid.UUID) ([]Token, error) {
	linhas, err := r.pool.Query(ctx, `SELECT id, nome, criado_em, ultimo_uso_em FROM tokens_acesso
		WHERE usuario_id = $1 AND revogado_em IS NULL ORDER BY criado_em DESC, id`, usuarioID)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(linhas, func(l pgx.CollectableRow) (Token, error) {
		var t Token
		err := l.Scan(&t.ID, &t.Nome, &t.CriadoEm, &t.UltimoUsoEm)
		return t, err
	})
}

func (r *Repositorio) Revogar(ctx context.Context, usuarioID, id uuid.UUID) error {
	tag, err := r.pool.Exec(ctx, `UPDATE tokens_acesso SET revogado_em = $3
		WHERE usuario_id = $1 AND id = $2 AND revogado_em IS NULL`, usuarioID, id, r.agora())
	if err == nil && tag.RowsAffected() == 0 {
		return ErrNaoEncontrado
	}
	return err
}

// Autenticar acha o dono de um token ativo e registra o uso.
func (r *Repositorio) Autenticar(ctx context.Context, segredo string) (usuarioID, tokenID uuid.UUID, err error) {
	if !strings.HasPrefix(segredo, Prefixo) {
		return uuid.Nil, uuid.Nil, ErrInvalido
	}
	err = r.pool.QueryRow(ctx, `UPDATE tokens_acesso SET ultimo_uso_em = $2
		WHERE hash = $1 AND revogado_em IS NULL RETURNING usuario_id, id`, resumo(segredo), r.agora()).Scan(&usuarioID, &tokenID)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, uuid.Nil, ErrInvalido
	}
	return usuarioID, tokenID, err
}
