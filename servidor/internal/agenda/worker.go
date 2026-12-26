package agenda

import (
	"context"
	"log/slog"
	"time"

	"github.com/google/uuid"
)

// Cutucar pede uma reconciliação do usuário fora do ciclo; não bloqueia e ignora o backoff.
func (r *Reconciliador) Cutucar(usuarioID uuid.UUID) {
	select {
	case r.cutucoes <- usuarioID:
	default:
	}
}

func (r *Reconciliador) devidos(ctx context.Context) ([]uuid.UUID, error) {
	linhas, err := r.pool.Query(ctx, `SELECT usuario_id FROM integracoes_google
		WHERE estado = 'ativa' AND (proxima_tentativa IS NULL OR proxima_tentativa <= $1)`, r.agora())
	if err != nil {
		return nil, err
	}
	defer linhas.Close()
	var r2 []uuid.UUID
	for linhas.Next() {
		var u uuid.UUID
		if err := linhas.Scan(&u); err != nil {
			return nil, err
		}
		r2 = append(r2, u)
	}
	return r2, linhas.Err()
}

func (r *Reconciliador) reconciliarLogando(ctx context.Context, u uuid.UUID) {
	if err := r.Reconciliar(ctx, u); err != nil && ctx.Err() == nil {
		slog.Warn("reconciliação com o Google Agenda falhou", "usuario", u, "erro", mensagemCurta(err))
	}
}

func (r *Reconciliador) ciclo(ctx context.Context) {
	us, err := r.devidos(ctx)
	if err != nil {
		if ctx.Err() == nil {
			slog.Warn("listar integrações do Google Agenda", "erro", err)
		}
		return
	}
	for _, u := range us {
		r.reconciliarLogando(ctx, u)
	}
}

func (r *Reconciliador) Rodar(ctx context.Context, intervalo time.Duration) {
	t := time.NewTicker(intervalo)
	defer t.Stop()
	r.ciclo(ctx)
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			r.ciclo(ctx)
		case u := <-r.cutucoes:
			pendentes := map[uuid.UUID]bool{u: true}
		juntar:
			for {
				select {
				case v := <-r.cutucoes:
					pendentes[v] = true
				default:
					break juntar
				}
			}
			for v := range pendentes {
				r.reconciliarLogando(ctx, v)
			}
		}
	}
}
