package tarefas

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/cadastros"
)

type Servico struct {
	pool    *pgxpool.Pool
	setores *cadastros.Repositorio
	agora   func() time.Time
}

func NovoServico(pool *pgxpool.Pool, setores *cadastros.Repositorio, agora func() time.Time) *Servico {
	return &Servico{pool: pool, setores: setores, agora: agora}
}

func invalido(motivo string) error { return fmt.Errorf("%w: %s", ErrValidacao, motivo) }

func validarEntrada(e *EntradaTarefa) error {
	e.Nome = strings.TrimSpace(e.Nome)
	if e.Nome == "" {
		return invalido("nome vazio")
	}
	if e.Prioridade == "" {
		e.Prioridade = PrioridadeMedia
	}
	if !e.Prioridade.valida() {
		return invalido("prioridade inválida")
	}
	if e.ProgressoManual != nil && (*e.ProgressoManual < 0 || *e.ProgressoManual > 100) {
		return invalido("progresso manual deve estar entre 0 e 100")
	}
	if e.LembreteMinutosAntes != nil && *e.LembreteMinutosAntes < 0 {
		return invalido("lembrete não pode ser negativo")
	}
	if e.DiaInteiro {
		if e.Inicio != nil || e.Fim != nil {
			return invalido("tarefa de dia inteiro usa só datas, sem hora")
		}
		if e.InicioDia != nil && e.FimDia != nil && e.FimDia.Antes(*e.InicioDia) {
			return invalido(ErrPeriodoInvertido.Error())
		}
	} else {
		if e.InicioDia != nil || e.FimDia != nil {
			return invalido("datas sem hora exigem dia inteiro")
		}
		if err := ValidarPeriodo(Periodo{Inicio: e.Inicio, Fim: e.Fim}); err != nil {
			return invalido(err.Error())
		}
	}
	if e.Recorrencia != nil {
		if err := e.Recorrencia.Validar(); err != nil {
			return invalido(err.Error())
		}
	}
	for _, j := range e.Janelas {
		if len(j.DiasSemana) == 0 {
			return invalido("janela sem dias da semana")
		}
		for _, d := range j.DiasSemana {
			if d < time.Sunday || d > time.Saturday {
				return invalido("dia da semana deve estar entre 0 e 6")
			}
		}
		for _, h := range []struct{ Hora, Minuto int }{j.Inicio, j.Fim} {
			if h.Hora < 0 || h.Hora > 23 || h.Minuto < 0 || h.Minuto > 59 {
				return invalido("hora da janela fora de 00:00 a 23:59")
			}
		}
	}
	for i := range e.Metas {
		if strings.TrimSpace(e.Metas[i].Texto) == "" {
			return invalido("meta sem texto")
		}
	}
	return nil
}

func (s *Servico) verificarSetor(ctx context.Context, usuarioID, setorID uuid.UUID) error {
	st, err := s.setores.ObterSetor(ctx, usuarioID, setorID)
	if errors.Is(err, cadastros.ErrNaoEncontrado) {
		return ErrNaoEncontrado
	}
	if err != nil {
		return err
	}
	if st.Arquivado {
		return ErrSetorArquivado
	}
	return nil
}

func (s *Servico) Criar(ctx context.Context, usuarioID uuid.UUID, e EntradaTarefa) (Tarefa, error) {
	if err := validarEntrada(&e); err != nil {
		return Tarefa{}, err
	}
	if e.PaiID == nil && e.SetorID == nil {
		return Tarefa{}, ErrSetorObrigatorio
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Tarefa{}, err
	}
	defer tx.Rollback(ctx)

	var setorID uuid.UUID
	if e.PaiID != nil {
		if err := travarUsuario(ctx, tx, usuarioID); err != nil {
			return Tarefa{}, err
		}
		pai, ok, err := obterPai(ctx, tx, usuarioID, *e.PaiID)
		if err != nil {
			return Tarefa{}, err
		}
		if !ok {
			return Tarefa{}, ErrNaoEncontrado
		}
		if pai.recorrente {
			return Tarefa{}, ErrRecorrenteSemFilhos
		}
		if e.SetorID != nil && *e.SetorID != pai.setorID {
			return Tarefa{}, ErrSetorDivergente
		}
		setorID = pai.setorID
	} else {
		setorID = *e.SetorID
	}

	codigo, ok, err := proximoCodigo(ctx, tx, usuarioID, setorID)
	if err != nil {
		return Tarefa{}, err
	}
	if !ok {
		if err := s.verificarSetor(ctx, usuarioID, setorID); err != nil {
			return Tarefa{}, err
		}
		return Tarefa{}, ErrSetorArquivado
	}

	if e.OrigemID != nil {
		existe, err := origemExiste(ctx, tx, usuarioID, *e.OrigemID)
		if err != nil {
			return Tarefa{}, err
		}
		if !existe {
			return Tarefa{}, invalido("origem inexistente")
		}
	}

	id, err := inserirTarefa(ctx, tx, usuarioID, setorID, codigo, e, s.agora())
	if err != nil {
		return Tarefa{}, fmt.Errorf("criar tarefa: %w", err)
	}

	if len(e.CategoriaIDs) > 0 {
		unicas := map[uuid.UUID]bool{}
		var ids []uuid.UUID
		for _, c := range e.CategoriaIDs {
			if !unicas[c] {
				unicas[c] = true
				ids = append(ids, c)
			}
		}
		n, err := inserirCategorias(ctx, tx, usuarioID, id, ids)
		if err != nil {
			return Tarefa{}, err
		}
		if n != int64(len(ids)) {
			return Tarefa{}, invalido("categoria inexistente")
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return Tarefa{}, err
	}
	return s.Obter(ctx, usuarioID, id)
}

func (s *Servico) Obter(ctx context.Context, usuarioID, id uuid.UUID) (Tarefa, error) {
	lista, err := carregarSubarvores(ctx, s.pool, usuarioID, `id = $2`, id)
	if err != nil {
		return Tarefa{}, fmt.Errorf("obter tarefa: %w", err)
	}
	raizes := montarArvore(lista)
	if len(raizes) == 0 {
		return Tarefa{}, ErrNaoEncontrado
	}
	return raizes[0].Tarefa, nil
}

func (s *Servico) Arvore(ctx context.Context, usuarioID, setorID uuid.UUID) ([]NoArvore, error) {
	if _, err := s.setores.ObterSetor(ctx, usuarioID, setorID); err != nil {
		if errors.Is(err, cadastros.ErrNaoEncontrado) {
			return nil, ErrNaoEncontrado
		}
		return nil, err
	}
	lista, err := carregarSubarvores(ctx, s.pool, usuarioID, `setor_id = $2 AND pai_id IS NULL`, setorID)
	if err != nil {
		return nil, fmt.Errorf("árvore do setor: %w", err)
	}
	return montarArvore(lista), nil
}

func (s *Servico) Mover(ctx context.Context, usuarioID, id uuid.UUID, novoPaiID *uuid.UUID, novoSetorID *uuid.UUID) (Tarefa, error) {
	if (novoPaiID == nil) == (novoSetorID == nil) {
		return Tarefa{}, invalido("informe exatamente um destino: novo pai ou novo setor")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Tarefa{}, err
	}
	defer tx.Rollback(ctx)
	if err := travarUsuario(ctx, tx, usuarioID); err != nil {
		return Tarefa{}, err
	}

	var existe bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM tarefas WHERE id = $1 AND usuario_id = $2)`, id, usuarioID).Scan(&existe); err != nil {
		return Tarefa{}, err
	}
	if !existe {
		return Tarefa{}, ErrNaoEncontrado
	}

	var setorID uuid.UUID
	if novoPaiID != nil {
		pai, ok, err := obterPai(ctx, tx, usuarioID, *novoPaiID)
		if err != nil {
			return Tarefa{}, err
		}
		if !ok {
			return Tarefa{}, ErrNaoEncontrado
		}
		ciclo, err := ehDescendenteOuIgual(ctx, tx, usuarioID, id, *novoPaiID)
		if err != nil {
			return Tarefa{}, err
		}
		if ciclo {
			return Tarefa{}, ErrCiclo
		}
		if pai.recorrente {
			return Tarefa{}, ErrRecorrenteSemFilhos
		}
		setorID = pai.setorID
	} else {
		setorID = *novoSetorID
	}
	if err := s.verificarSetor(ctx, usuarioID, setorID); err != nil {
		return Tarefa{}, err
	}

	if _, err := tx.Exec(ctx, `UPDATE tarefas SET pai_id = $3, alterada_em = $4 WHERE id = $1 AND usuario_id = $2`,
		id, usuarioID, novoPaiID, s.agora()); err != nil {
		return Tarefa{}, fmt.Errorf("mover tarefa: %w", err)
	}
	if err := trocarSetorDaSubarvore(ctx, tx, usuarioID, id, setorID); err != nil {
		return Tarefa{}, fmt.Errorf("mover tarefa: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return Tarefa{}, err
	}
	return s.Obter(ctx, usuarioID, id)
}

func (s *Servico) Excluir(ctx context.Context, usuarioID, id uuid.UUID) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := travarUsuario(ctx, tx, usuarioID); err != nil {
		return err
	}
	tag, err := tx.Exec(ctx, `DELETE FROM tarefas WHERE id = $1 AND usuario_id = $2`, id, usuarioID)
	if err != nil {
		return fmt.Errorf("excluir tarefa: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return ErrNaoEncontrado
	}
	return tx.Commit(ctx)
}

func montarArvore(lista []*Tarefa) []NoArvore {
	presentes := map[uuid.UUID]bool{}
	filhos := map[uuid.UUID][]*Tarefa{}
	var raizes []*Tarefa
	for _, t := range lista {
		presentes[t.ID] = true
	}
	for _, t := range lista {
		if t.PaiID != nil && presentes[*t.PaiID] {
			filhos[*t.PaiID] = append(filhos[*t.PaiID], t)
		} else {
			raizes = append(raizes, t)
		}
	}
	var montar func(t *Tarefa) (NoArvore, NoProgresso)
	montar = func(t *Tarefa) (NoArvore, NoProgresso) {
		no := NoArvore{Tarefa: *t}
		np := NoProgresso{Estado: t.Estado, Manual: t.ProgressoManual}
		for _, m := range t.Metas {
			np.Metas = append(np.Metas, m.Feita)
		}
		for _, f := range filhos[t.ID] {
			fn, fp := montar(f)
			no.Filhos = append(no.Filhos, fn)
			np.Filhos = append(np.Filhos, fp)
		}
		no.TemFilhos = len(no.Filhos) > 0
		no.Progresso = Progresso(np)
		no.PeriodoEfetivo = periodoEfetivo(no)
		return no, np
	}
	r := make([]NoArvore, 0, len(raizes))
	for _, t := range raizes {
		n, _ := montar(t)
		r = append(r, n)
	}
	return r
}

func copiar(t *time.Time) *time.Time {
	if t == nil {
		return nil
	}
	v := *t
	return &v
}

func periodoProprio(t Tarefa) Periodo {
	if t.DiaInteiro {
		p := Periodo{Inicio: dataParaTempo(t.InicioDia)}
		if t.FimDia != nil {
			f := t.FimDia.FimEm(time.UTC)
			p.Fim = &f
		}
		return p
	}
	return Periodo{Inicio: copiar(t.Inicio), Fim: copiar(t.Fim)}
}

// periodoEfetivo é o ponto de extensão da Task 8 (derivação para pais não fixos).
func periodoEfetivo(no NoArvore) Periodo {
	return periodoProprio(no.Tarefa)
}
