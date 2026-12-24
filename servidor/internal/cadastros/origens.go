package cadastros

import (
	"context"
	"fmt"

	"github.com/google/uuid"
)

type Origem struct {
	ID   uuid.UUID
	Nome string
}

func (r *Repositorio) CriarOrigem(ctx context.Context, usuarioID uuid.UUID, nome string) (Origem, error) {
	var o Origem
	err := r.pool.QueryRow(ctx,
		`INSERT INTO origens (usuario_id, nome) VALUES ($1, $2) RETURNING id, nome`,
		usuarioID, nome).Scan(&o.ID, &o.Nome)
	if err != nil {
		return Origem{}, fmt.Errorf("criar origem: %w", traduzirErro(err))
	}
	return o, nil
}

func (r *Repositorio) ListarOrigens(ctx context.Context, usuarioID uuid.UUID) ([]Origem, error) {
	linhas, err := r.pool.Query(ctx, `SELECT id, nome FROM origens WHERE usuario_id = $1 ORDER BY lower(nome), id`, usuarioID)
	if err != nil {
		return nil, fmt.Errorf("listar origens: %w", err)
	}
	defer linhas.Close()
	var lista []Origem
	for linhas.Next() {
		var o Origem
		if err := linhas.Scan(&o.ID, &o.Nome); err != nil {
			return nil, fmt.Errorf("listar origens: %w", err)
		}
		lista = append(lista, o)
	}
	return lista, linhas.Err()
}

func (r *Repositorio) EditarOrigem(ctx context.Context, usuarioID, id uuid.UUID, nome string) (Origem, error) {
	var o Origem
	err := r.pool.QueryRow(ctx,
		`UPDATE origens SET nome = $3 WHERE id = $1 AND usuario_id = $2 RETURNING id, nome`,
		id, usuarioID, nome).Scan(&o.ID, &o.Nome)
	if err != nil {
		return Origem{}, fmt.Errorf("editar origem: %w", traduzirErro(err))
	}
	return o, nil
}

func (r *Repositorio) ExcluirOrigem(ctx context.Context, usuarioID, id uuid.UUID) error {
	tag, err := r.pool.Exec(ctx, `DELETE FROM origens WHERE id = $1 AND usuario_id = $2`, id, usuarioID)
	if err != nil {
		return fmt.Errorf("excluir origem: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNaoEncontrado
	}
	return nil
}
