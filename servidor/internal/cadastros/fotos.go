package cadastros

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
)

type FotoSetor struct {
	Tipo       string
	Dados      []byte
	AlteradaEm time.Time
}

func (r *Repositorio) GravarFotoSetor(ctx context.Context, usuarioID, id uuid.UUID, tipo string, dados []byte) error {
	tag, err := r.pool.Exec(ctx, `INSERT INTO setor_fotos (setor_id, tipo, dados)
		SELECT id, $3, $4 FROM setores WHERE id = $1 AND usuario_id = $2
		ON CONFLICT (setor_id) DO UPDATE SET tipo = EXCLUDED.tipo, dados = EXCLUDED.dados,
			alterada_em = greatest(now(), setor_fotos.alterada_em + interval '1 microsecond')`,
		id, usuarioID, tipo, dados)
	if err != nil {
		return fmt.Errorf("gravar foto: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNaoEncontrado
	}
	return nil
}

func (r *Repositorio) ObterFotoSetor(ctx context.Context, usuarioID, id uuid.UUID) (FotoSetor, error) {
	var f FotoSetor
	err := r.pool.QueryRow(ctx, `SELECT f.tipo, f.dados, f.alterada_em FROM setor_fotos f
		JOIN setores s ON s.id = f.setor_id WHERE f.setor_id = $1 AND s.usuario_id = $2`, id, usuarioID).
		Scan(&f.Tipo, &f.Dados, &f.AlteradaEm)
	if err != nil {
		return FotoSetor{}, fmt.Errorf("obter foto: %w", traduzirErro(err))
	}
	return f, nil
}

func (r *Repositorio) RemoverFotoSetor(ctx context.Context, usuarioID, id uuid.UUID) error {
	if _, err := r.ObterSetor(ctx, usuarioID, id); err != nil {
		return err
	}
	if _, err := r.pool.Exec(ctx, `DELETE FROM setor_fotos WHERE setor_id = $1`, id); err != nil {
		return fmt.Errorf("remover foto: %w", err)
	}
	return nil
}
