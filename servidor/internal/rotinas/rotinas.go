package rotinas

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/datas"
)

var (
	ErrNaoEncontrado = errors.New("rotina não encontrada")
	ErrValidacao     = errors.New("dados inválidos")
)

const (
	maxNome     = 80
	maxFrase    = 140
	maxHorarios = 6
)

var (
	padraoHora = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)
	padraoCor  = regexp.MustCompile(`^#[0-9A-Fa-f]{6}$`)
)

type Entrada struct {
	Nome       string
	Icone      string
	Cor        *string
	Frase      string
	DiasSemana []int
	Horarios   []string
	Ativa      bool
}

type Rotina struct {
	ID         uuid.UUID
	Nome       string
	Icone      string
	Cor        *string
	Frase      string
	DiasSemana []int
	Horarios   []string
	Ativa      bool
	Ordem      int
	CriadaEm   time.Time
	AlteradaEm time.Time

	Sequencia    int
	FeitaHoje    bool
	PrevistaHoje bool
}

type Repositorio struct {
	pool *pgxpool.Pool
}

func NovoRepositorio(pool *pgxpool.Pool) *Repositorio {
	return &Repositorio{pool: pool}
}

func invalido(motivo string) error {
	return fmt.Errorf("%w: %s", ErrValidacao, motivo)
}

func normalizar(e Entrada) (Entrada, error) {
	e.Nome = strings.TrimSpace(e.Nome)
	e.Frase = strings.TrimSpace(e.Frase)
	e.Icone = strings.TrimSpace(e.Icone)
	switch {
	case e.Nome == "" || utf8.RuneCountInString(e.Nome) > maxNome:
		return e, invalido(fmt.Sprintf("nome deve ter de 1 a %d caracteres", maxNome))
	case e.Icone == "":
		return e, invalido("ícone obrigatório")
	case utf8.RuneCountInString(e.Frase) > maxFrase:
		return e, invalido(fmt.Sprintf("frase com mais de %d caracteres", maxFrase))
	case e.Cor != nil && !padraoCor.MatchString(*e.Cor):
		return e, invalido("cor deve ser #RRGGBB")
	}
	dias := slices.Clone(e.DiasSemana)
	slices.Sort(dias)
	dias = slices.Compact(dias)
	if len(dias) == 0 || dias[0] < 0 || dias[len(dias)-1] > 6 {
		return e, invalido("dias da semana de 0 (domingo) a 6, ao menos um")
	}
	horas := slices.Clone(e.Horarios)
	slices.Sort(horas)
	horas = slices.Compact(horas)
	if len(horas) > maxHorarios {
		return e, invalido(fmt.Sprintf("no máximo %d horários", maxHorarios))
	}
	for _, h := range horas {
		if !padraoHora.MatchString(h) {
			return e, invalido(fmt.Sprintf("horário inválido %q", h))
		}
	}
	if horas == nil {
		horas = []string{}
	}
	e.DiasSemana, e.Horarios = dias, horas
	return e, nil
}

func Sequencia(dias []int, marcas map[datas.Data]bool, hoje datas.Data) int {
	if len(marcas) == 0 {
		return 0
	}
	primeira := hoje
	for m := range marcas {
		if m.Antes(primeira) {
			primeira = m
		}
	}
	prevista := func(x datas.Data) bool { return slices.Contains(dias, int(x.DiaDaSemana())) }
	n := 0
	for x := hoje; !x.Antes(primeira); x = x.Somar(-1) {
		if !prevista(x) {
			continue
		}
		if marcas[x] {
			n++
		} else if x != hoje {
			break
		}
	}
	return n
}

const colunas = `id, nome, icone, cor, frase, dias_semana, horarios, ativa, ordem, criada_em, alterada_em`

func ler(l pgx.Row) (Rotina, error) {
	var r Rotina
	var dias []int32
	err := l.Scan(&r.ID, &r.Nome, &r.Icone, &r.Cor, &r.Frase, &dias, &r.Horarios, &r.Ativa, &r.Ordem, &r.CriadaEm, &r.AlteradaEm)
	for _, x := range dias {
		r.DiasSemana = append(r.DiasSemana, int(x))
	}
	if r.Horarios == nil {
		r.Horarios = []string{}
	}
	return r, err
}

func traduzir(err error) error {
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNaoEncontrado
	}
	return err
}

func (r *Repositorio) Criar(ctx context.Context, usuarioID uuid.UUID, e Entrada) (Rotina, error) {
	e, err := normalizar(e)
	if err != nil {
		return Rotina{}, err
	}
	x, err := ler(r.pool.QueryRow(ctx, `INSERT INTO rotinas (usuario_id, nome, icone, cor, frase, dias_semana, horarios, ordem)
		VALUES ($1, $2, $3, $4, $5, $6, $7, (SELECT COALESCE(MAX(ordem), 0) + 1 FROM rotinas WHERE usuario_id = $1))
		RETURNING `+colunas, usuarioID, e.Nome, e.Icone, e.Cor, e.Frase, e.DiasSemana, e.Horarios))
	if err != nil {
		return Rotina{}, fmt.Errorf("criar rotina: %w", err)
	}
	return x, nil
}

func (r *Repositorio) Obter(ctx context.Context, usuarioID, id uuid.UUID) (Rotina, error) {
	x, err := ler(r.pool.QueryRow(ctx, `SELECT `+colunas+` FROM rotinas WHERE id = $1 AND usuario_id = $2`, id, usuarioID))
	if err != nil {
		return Rotina{}, fmt.Errorf("obter rotina: %w", traduzir(err))
	}
	return x, nil
}

func (r *Repositorio) Editar(ctx context.Context, usuarioID, id uuid.UUID, e Entrada) (Rotina, error) {
	e, err := normalizar(e)
	if err != nil {
		return Rotina{}, err
	}
	x, err := ler(r.pool.QueryRow(ctx, `UPDATE rotinas SET nome = $3, icone = $4, cor = $5, frase = $6, dias_semana = $7,
		horarios = $8, ativa = $9, alterada_em = greatest(now(), alterada_em + interval '1 microsecond')
		WHERE id = $1 AND usuario_id = $2 RETURNING `+colunas,
		id, usuarioID, e.Nome, e.Icone, e.Cor, e.Frase, e.DiasSemana, e.Horarios, e.Ativa))
	if err != nil {
		return Rotina{}, fmt.Errorf("editar rotina: %w", traduzir(err))
	}
	return x, nil
}

func (r *Repositorio) Excluir(ctx context.Context, usuarioID, id uuid.UUID) error {
	tag, err := r.pool.Exec(ctx, `DELETE FROM rotinas WHERE id = $1 AND usuario_id = $2`, id, usuarioID)
	if err != nil {
		return fmt.Errorf("excluir rotina: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNaoEncontrado
	}
	return nil
}

func (r *Repositorio) Marcar(ctx context.Context, usuarioID, id uuid.UUID, data datas.Data) error {
	if _, err := r.Obter(ctx, usuarioID, id); err != nil {
		return err
	}
	_, err := r.pool.Exec(ctx, `INSERT INTO rotina_marcas (rotina_id, data) VALUES ($1, $2::date) ON CONFLICT DO NOTHING`, id, data.String())
	if err != nil {
		return fmt.Errorf("marcar rotina: %w", err)
	}
	return nil
}

func (r *Repositorio) Desmarcar(ctx context.Context, usuarioID, id uuid.UUID, data datas.Data) error {
	if _, err := r.Obter(ctx, usuarioID, id); err != nil {
		return err
	}
	if _, err := r.pool.Exec(ctx, `DELETE FROM rotina_marcas WHERE rotina_id = $1 AND data = $2::date`, id, data.String()); err != nil {
		return fmt.Errorf("desmarcar rotina: %w", err)
	}
	return nil
}

func (r *Repositorio) Listar(ctx context.Context, usuarioID uuid.UUID, hoje datas.Data) ([]Rotina, error) {
	linhas, err := r.pool.Query(ctx, `SELECT `+colunas+` FROM rotinas WHERE usuario_id = $1 ORDER BY ordem, criada_em, id`, usuarioID)
	if err != nil {
		return nil, fmt.Errorf("listar rotinas: %w", err)
	}
	lista, err := pgx.CollectRows(linhas, func(l pgx.CollectableRow) (Rotina, error) { return ler(l) })
	if err != nil {
		return nil, fmt.Errorf("listar rotinas: %w", err)
	}
	marcas := map[uuid.UUID]map[datas.Data]bool{}
	ml, err := r.pool.Query(ctx, `SELECT m.rotina_id, to_char(m.data, 'YYYY-MM-DD') FROM rotina_marcas m
		JOIN rotinas r ON r.id = m.rotina_id WHERE r.usuario_id = $1 AND m.data <= $2::date`, usuarioID, hoje.String())
	if err != nil {
		return nil, fmt.Errorf("listar marcas: %w", err)
	}
	defer ml.Close()
	for ml.Next() {
		var id uuid.UUID
		var s string
		if err := ml.Scan(&id, &s); err != nil {
			return nil, fmt.Errorf("listar marcas: %w", err)
		}
		dt, err := datas.Analisar(s)
		if err != nil {
			return nil, err
		}
		if marcas[id] == nil {
			marcas[id] = map[datas.Data]bool{}
		}
		marcas[id][dt] = true
	}
	if err := ml.Err(); err != nil {
		return nil, fmt.Errorf("listar marcas: %w", err)
	}
	for i := range lista {
		m := marcas[lista[i].ID]
		lista[i].Sequencia = Sequencia(lista[i].DiasSemana, m, hoje)
		lista[i].FeitaHoje = m[hoje]
		lista[i].PrevistaHoje = slices.Contains(lista[i].DiasSemana, int(hoje.DiaDaSemana()))
	}
	return lista, nil
}
