package cadastros

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrNaoEncontrado   = errors.New("não encontrado")
	ErrDuplicado       = errors.New("já existe")
	ErrPrefixoInvalido = errors.New("prefixo inválido: use de 2 a 5 letras")
	ErrValidacao       = errors.New("dados inválidos")
)

var padraoPrefixo = regexp.MustCompile(`^[A-Z]{2,5}$`)

type Repositorio struct {
	pool *pgxpool.Pool
}

func NovoRepositorio(pool *pgxpool.Pool) *Repositorio {
	return &Repositorio{pool: pool}
}

type Setor struct {
	ID         uuid.UUID
	Nome       string
	Prefixo    string
	Cor        *string
	Descricao  *string
	Arquivado  bool
	FotoVersao *time.Time
}

func traduzirErro(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNaoEncontrado
	}
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return ErrDuplicado
	}
	return err
}

func normalizarPrefixo(p string) (string, error) {
	p = strings.ToUpper(strings.TrimSpace(p))
	if !padraoPrefixo.MatchString(p) {
		return "", ErrPrefixoInvalido
	}
	return p, nil
}

const maxDescricaoSetor = 280

func validarDescricao(d *string) error {
	if d != nil && utf8.RuneCountInString(*d) > maxDescricaoSetor {
		return fmt.Errorf("%w: descrição com mais de %d caracteres", ErrValidacao, maxDescricaoSetor)
	}
	return nil
}

const colunasSetor = `id, nome, prefixo, cor, descricao, arquivado,
	(SELECT f.alterada_em FROM setor_fotos f WHERE f.setor_id = setores.id)`

// proximoNumeroSQL continua a numeração já usada pelo prefixo $3 nas tarefas do usuário $1.
const proximoNumeroSQL = `(SELECT 1 + COALESCE(MAX(substring(codigo FROM char_length($3) + 2)::bigint), 0)
	FROM tarefas WHERE usuario_id = $1 AND codigo ~ ('^' || $3 || '-[0-9]+$'))`

func lerSetor(l pgx.Row) (Setor, error) {
	var s Setor
	err := l.Scan(&s.ID, &s.Nome, &s.Prefixo, &s.Cor, &s.Descricao, &s.Arquivado, &s.FotoVersao)
	return s, err
}

func (r *Repositorio) CriarSetor(ctx context.Context, usuarioID uuid.UUID, nome, prefixo string, cor, descricao *string) (Setor, error) {
	p, err := normalizarPrefixo(prefixo)
	if err != nil {
		return Setor{}, err
	}
	if err := validarDescricao(descricao); err != nil {
		return Setor{}, err
	}
	s, err := lerSetor(r.pool.QueryRow(ctx,
		`INSERT INTO setores (usuario_id, nome, prefixo, cor, descricao, proximo_numero)
		 VALUES ($1, $2, $3, $4, $5, `+proximoNumeroSQL+`) RETURNING `+colunasSetor,
		usuarioID, nome, p, cor, descricao))
	if err != nil {
		return Setor{}, fmt.Errorf("criar setor: %w", traduzirErro(err))
	}
	return s, nil
}

func (r *Repositorio) ListarSetores(ctx context.Context, usuarioID uuid.UUID, incluirArquivados bool) ([]Setor, error) {
	linhas, err := r.pool.Query(ctx,
		`SELECT `+colunasSetor+` FROM setores WHERE usuario_id = $1 AND ($2 OR NOT arquivado) ORDER BY criado_em, id`,
		usuarioID, incluirArquivados)
	if err != nil {
		return nil, fmt.Errorf("listar setores: %w", err)
	}
	defer linhas.Close()
	var lista []Setor
	for linhas.Next() {
		s, err := lerSetor(linhas)
		if err != nil {
			return nil, fmt.Errorf("listar setores: %w", err)
		}
		lista = append(lista, s)
	}
	return lista, linhas.Err()
}

func (r *Repositorio) EditarSetor(ctx context.Context, usuarioID, id uuid.UUID, nome, prefixo string, cor, descricao *string) (Setor, error) {
	p, err := normalizarPrefixo(prefixo)
	if err != nil {
		return Setor{}, err
	}
	if err := validarDescricao(descricao); err != nil {
		return Setor{}, err
	}
	s, err := lerSetor(r.pool.QueryRow(ctx,
		`UPDATE setores SET nome = $2, prefixo = $3, cor = $4, descricao = $6,
		 proximo_numero = CASE WHEN prefixo = $3 THEN proximo_numero ELSE `+proximoNumeroSQL+` END
		 WHERE usuario_id = $1 AND id = $5 RETURNING `+colunasSetor,
		usuarioID, nome, p, cor, id, descricao))
	if err != nil {
		return Setor{}, fmt.Errorf("editar setor: %w", traduzirErro(err))
	}
	return s, nil
}

func (r *Repositorio) ArquivarSetor(ctx context.Context, usuarioID, id uuid.UUID, arquivado bool) error {
	tag, err := r.pool.Exec(ctx, `UPDATE setores SET arquivado = $3 WHERE id = $1 AND usuario_id = $2`, id, usuarioID, arquivado)
	if err != nil {
		return fmt.Errorf("arquivar setor: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNaoEncontrado
	}
	return nil
}

func (r *Repositorio) ObterSetor(ctx context.Context, usuarioID, id uuid.UUID) (Setor, error) {
	s, err := lerSetor(r.pool.QueryRow(ctx,
		`SELECT `+colunasSetor+` FROM setores WHERE id = $1 AND usuario_id = $2`, id, usuarioID))
	if err != nil {
		return Setor{}, fmt.Errorf("obter setor: %w", traduzirErro(err))
	}
	return s, nil
}
