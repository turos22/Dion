package cadastros

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrNaoEncontrado   = errors.New("não encontrado")
	ErrDuplicado       = errors.New("já existe")
	ErrPrefixoInvalido = errors.New("prefixo inválido: use de 2 a 5 letras")
)

var padraoPrefixo = regexp.MustCompile(`^[A-Z]{2,5}$`)

type Repositorio struct {
	pool *pgxpool.Pool
}

func NovoRepositorio(pool *pgxpool.Pool) *Repositorio {
	return &Repositorio{pool: pool}
}

type Setor struct {
	ID        uuid.UUID
	Nome      string
	Prefixo   string
	Cor       *string
	Arquivado bool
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

const colunasSetor = `id, nome, prefixo, cor, arquivado`

func lerSetor(l pgx.Row) (Setor, error) {
	var s Setor
	err := l.Scan(&s.ID, &s.Nome, &s.Prefixo, &s.Cor, &s.Arquivado)
	return s, err
}

func (r *Repositorio) CriarSetor(ctx context.Context, usuarioID uuid.UUID, nome, prefixo string, cor *string) (Setor, error) {
	p, err := normalizarPrefixo(prefixo)
	if err != nil {
		return Setor{}, err
	}
	s, err := lerSetor(r.pool.QueryRow(ctx,
		`INSERT INTO setores (usuario_id, nome, prefixo, cor) VALUES ($1, $2, $3, $4) RETURNING `+colunasSetor,
		usuarioID, nome, p, cor))
	if err != nil {
		return Setor{}, fmt.Errorf("criar setor: %w", traduzirErro(err))
	}
	return s, nil
}

func (r *Repositorio) ListarSetores(ctx context.Context, usuarioID uuid.UUID, incluirArquivados bool) ([]Setor, error) {
	linhas, err := r.pool.Query(ctx,
		`SELECT `+colunasSetor+` FROM setores WHERE usuario_id = $1 AND ($2 OR NOT arquivado) ORDER BY nome, id`,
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

func (r *Repositorio) EditarSetor(ctx context.Context, usuarioID, id uuid.UUID, nome, prefixo string, cor *string) (Setor, error) {
	p, err := normalizarPrefixo(prefixo)
	if err != nil {
		return Setor{}, err
	}
	s, err := lerSetor(r.pool.QueryRow(ctx,
		`UPDATE setores SET nome = $3, prefixo = $4, cor = $5 WHERE id = $1 AND usuario_id = $2 RETURNING `+colunasSetor,
		id, usuarioID, nome, p, cor))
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
