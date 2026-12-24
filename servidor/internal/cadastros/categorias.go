package cadastros

import (
	"context"
	"fmt"

	"github.com/google/uuid"
)

type Categoria struct {
	ID   uuid.UUID
	Nome string
	Cor  *string
}

func (r *Repositorio) CriarCategoria(ctx context.Context, usuarioID uuid.UUID, nome string, cor *string) (Categoria, error) {
	var c Categoria
	err := r.pool.QueryRow(ctx,
		`INSERT INTO categorias (usuario_id, nome, cor) VALUES ($1, $2, $3) RETURNING id, nome, cor`,
		usuarioID, nome, cor).Scan(&c.ID, &c.Nome, &c.Cor)
	if err != nil {
		return Categoria{}, fmt.Errorf("criar categoria: %w", traduzirErro(err))
	}
	return c, nil
}

func (r *Repositorio) ListarCategorias(ctx context.Context, usuarioID uuid.UUID) ([]Categoria, error) {
	linhas, err := r.pool.Query(ctx, `SELECT id, nome, cor FROM categorias WHERE usuario_id = $1 ORDER BY lower(nome), id`, usuarioID)
	if err != nil {
		return nil, fmt.Errorf("listar categorias: %w", err)
	}
	defer linhas.Close()
	var lista []Categoria
	for linhas.Next() {
		var c Categoria
		if err := linhas.Scan(&c.ID, &c.Nome, &c.Cor); err != nil {
			return nil, fmt.Errorf("listar categorias: %w", err)
		}
		lista = append(lista, c)
	}
	return lista, linhas.Err()
}

func (r *Repositorio) EditarCategoria(ctx context.Context, usuarioID, id uuid.UUID, nome string, cor *string) (Categoria, error) {
	var c Categoria
	err := r.pool.QueryRow(ctx,
		`UPDATE categorias SET nome = $3, cor = $4 WHERE id = $1 AND usuario_id = $2 RETURNING id, nome, cor`,
		id, usuarioID, nome, cor).Scan(&c.ID, &c.Nome, &c.Cor)
	if err != nil {
		return Categoria{}, fmt.Errorf("editar categoria: %w", traduzirErro(err))
	}
	return c, nil
}

func (r *Repositorio) ExcluirCategoria(ctx context.Context, usuarioID, id uuid.UUID) error {
	tag, err := r.pool.Exec(ctx, `DELETE FROM categorias WHERE id = $1 AND usuario_id = $2`, id, usuarioID)
	if err != nil {
		return fmt.Errorf("excluir categoria: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNaoEncontrado
	}
	return nil
}
