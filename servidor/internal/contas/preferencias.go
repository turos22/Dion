package contas

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/datas"
)

var (
	ErrNaoEncontrado       = errors.New("não encontrado")
	ErrPreferenciaInvalida = errors.New("preferência inválida")
)

type Preferencias struct {
	Fuso          string
	ResumoAtivo   bool
	ResumoHorario datas.HoraDoDia
	Tema          string
}

func ObterPreferencias(ctx context.Context, pool *pgxpool.Pool, usuarioID uuid.UUID) (Preferencias, error) {
	var p Preferencias
	var horario string
	err := pool.QueryRow(ctx,
		`SELECT fuso, resumo_ativo, to_char(resumo_horario, 'HH24:MI'), tema FROM usuarios WHERE id = $1`,
		usuarioID).Scan(&p.Fuso, &p.ResumoAtivo, &horario, &p.Tema)
	if errors.Is(err, pgx.ErrNoRows) {
		return Preferencias{}, ErrNaoEncontrado
	}
	if err != nil {
		return Preferencias{}, fmt.Errorf("obter preferências: %w", err)
	}
	if p.ResumoHorario, err = datas.AnalisarHora(horario); err != nil {
		return Preferencias{}, err
	}
	return p, nil
}

func SalvarPreferencias(ctx context.Context, pool *pgxpool.Pool, usuarioID uuid.UUID, p Preferencias) error {
	if _, err := time.LoadLocation(p.Fuso); err != nil || p.Fuso == "" || p.Fuso == "Local" {
		return fmt.Errorf("%w: fuso %q desconhecido", ErrPreferenciaInvalida, p.Fuso)
	}
	switch p.Tema {
	case "sistema", "claro", "escuro":
	default:
		return fmt.Errorf("%w: tema %q", ErrPreferenciaInvalida, p.Tema)
	}
	h := p.ResumoHorario
	if h.Hora < 0 || h.Hora > 23 || h.Minuto < 0 || h.Minuto > 59 {
		return fmt.Errorf("%w: horário do resumo", ErrPreferenciaInvalida)
	}
	horario := fmt.Sprintf("%02d:%02d", h.Hora, h.Minuto)
	tag, err := pool.Exec(ctx,
		`UPDATE usuarios SET fuso = $2, resumo_ativo = $3, resumo_horario = $4::time, tema = $5 WHERE id = $1`,
		usuarioID, p.Fuso, p.ResumoAtivo, horario, p.Tema)
	if err != nil {
		return fmt.Errorf("salvar preferências: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNaoEncontrado
	}
	return nil
}

func Fuso(ctx context.Context, pool *pgxpool.Pool, usuarioID uuid.UUID) (*time.Location, error) {
	p, err := ObterPreferencias(ctx, pool, usuarioID)
	if err != nil {
		return nil, err
	}
	loc, err := time.LoadLocation(p.Fuso)
	if err != nil {
		return nil, fmt.Errorf("fuso do usuário: %w", err)
	}
	return loc, nil
}
