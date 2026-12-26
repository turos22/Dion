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
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/datas"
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
	if e.LembreteDestino == "" {
		e.LembreteDestino = DestinoApp
	}
	if !e.LembreteDestino.valido() {
		return invalido("destino do lembrete inválido")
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
		loc, err := s.fuso(ctx, usuarioID)
		if err != nil {
			return Tarefa{}, err
		}
		lim, err := limiteSob(ctx, tx, usuarioID, *e.PaiID, loc)
		if err != nil {
			return Tarefa{}, err
		}
		nova := NoArvore{Tarefa: tarefaDeEntrada(e)}
		if aj, err := ajustesDaSubarvore(nova, lim, loc, true); err != nil || len(aj) > 0 {
			return Tarefa{}, ErrForaDoPeriodo{Limite: *lim}
		}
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
		ids := semRepetidas(e.CategoriaIDs)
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
	loc, err := s.fuso(ctx, usuarioID)
	if err != nil {
		return Tarefa{}, err
	}
	lista, err := carregarSubarvores(ctx, s.pool, usuarioID, `id = $2`, id)
	if err != nil {
		return Tarefa{}, fmt.Errorf("obter tarefa: %w", err)
	}
	prog, err := s.dadosProgresso(ctx, s.pool, lista, loc)
	if err != nil {
		return Tarefa{}, err
	}
	raizes := montarArvore(lista, loc, prog)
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
	loc, err := s.fuso(ctx, usuarioID)
	if err != nil {
		return nil, err
	}
	lista, err := carregarSubarvores(ctx, s.pool, usuarioID, `setor_id = $2 AND pai_id IS NULL`, setorID)
	if err != nil {
		return nil, fmt.Errorf("árvore do setor: %w", err)
	}
	prog, err := s.dadosProgresso(ctx, s.pool, lista, loc)
	if err != nil {
		return nil, err
	}
	return montarArvore(lista, loc, prog), nil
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
		loc, err := s.fuso(ctx, usuarioID)
		if err != nil {
			return Tarefa{}, err
		}
		lim, err := limiteSob(ctx, tx, usuarioID, *novoPaiID, loc)
		if err != nil {
			return Tarefa{}, err
		}
		if lim != nil {
			lista, err := carregarSubarvores(ctx, tx, usuarioID, `id = $2`, id)
			if err != nil {
				return Tarefa{}, err
			}
			if aj, err := ajustesDaSubarvore(montarArvore(lista, loc, nil)[0], lim, loc, true); err != nil || len(aj) > 0 {
				return Tarefa{}, ErrForaDoPeriodo{Limite: *lim}
			}
		}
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

func montarArvore(lista []*Tarefa, loc *time.Location, prog *dadosProgresso) []NoArvore {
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
		if prog != nil && t.Recorrencia != nil {
			np.Ocorrencias = prog.contagem(t)
		}
		no.Progresso = Progresso(np)
		no.PeriodoEfetivo = periodoEfetivo(no, loc)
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

func periodoProprio(t Tarefa, loc *time.Location) Periodo {
	var ini, fim *datas.Data
	switch {
	case t.Recorrencia != nil:
		ini, fim = &t.Recorrencia.Inicio, t.Recorrencia.Fim
	case t.DiaInteiro:
		ini, fim = t.InicioDia, t.FimDia
	default:
		return Periodo{Inicio: copiar(t.Inicio), Fim: copiar(t.Fim)}
	}
	var p Periodo
	if ini != nil {
		v := ini.InicioEm(loc)
		p.Inicio = &v
	}
	if fim != nil {
		v := fim.FimEm(loc)
		p.Fim = &v
	}
	return p
}

func periodoEfetivo(no NoArvore, loc *time.Location) Periodo {
	if no.DatasFixas || len(no.Filhos) == 0 {
		return periodoProprio(no.Tarefa, loc)
	}
	filhos := make([]Periodo, len(no.Filhos))
	for i, f := range no.Filhos {
		filhos[i] = f.PeriodoEfetivo
	}
	d := PeriodoDerivado(filhos)
	return Periodo{Inicio: copiar(d.Inicio), Fim: copiar(d.Fim)}
}

func (s *Servico) fuso(ctx context.Context, usuarioID uuid.UUID) (*time.Location, error) {
	loc, err := contas.Fuso(ctx, s.pool, usuarioID)
	if errors.Is(err, contas.ErrNaoEncontrado) {
		return nil, ErrNaoEncontrado
	}
	return loc, err
}

func semRepetidas(ids []uuid.UUID) []uuid.UUID {
	vistas := map[uuid.UUID]bool{}
	var r []uuid.UUID
	for _, c := range ids {
		if !vistas[c] {
			vistas[c] = true
			r = append(r, c)
		}
	}
	return r
}

func intersecao(lim *Periodo, p Periodo) Periodo {
	r := Periodo{Inicio: copiar(p.Inicio), Fim: copiar(p.Fim)}
	if lim == nil {
		return r
	}
	if lim.Inicio != nil && (r.Inicio == nil || r.Inicio.Before(*lim.Inicio)) {
		r.Inicio = copiar(lim.Inicio)
	}
	if lim.Fim != nil && (r.Fim == nil || r.Fim.After(*lim.Fim)) {
		r.Fim = copiar(lim.Fim)
	}
	return r
}

// limiteSob é o período que restringe um filho de paiID: a interseção dos ancestrais fixos.
func limiteSob(ctx context.Context, q consultor, usuarioID, paiID uuid.UUID, loc *time.Location) (*Periodo, error) {
	ancestrais, err := carregarAncestrais(ctx, q, usuarioID, paiID)
	if err != nil {
		return nil, err
	}
	var lim *Periodo
	for _, a := range ancestrais {
		if a.DatasFixas {
			i := intersecao(lim, periodoProprio(*a, loc))
			lim = &i
		}
	}
	return lim, nil
}

// ajustarAoLimite devolve o período ajustado e se estava fora; erro se a tarefa
// usa dias inteiros e nenhum dia inteiro cabe no limite.
func ajustarAoLimite(t Tarefa, p, lim Periodo, loc *time.Location) (Periodo, bool, error) {
	semFim := t.Recorrencia != nil && p.Fim == nil && lim.Fim != nil
	if !semFim && ValidarDentro(p, lim) == nil {
		return p, false, nil
	}
	a := Ajustar(p, lim)
	if semFim {
		a.Fim = copiar(lim.Fim)
		if a.Inicio != nil && a.Inicio.After(*a.Fim) {
			a.Inicio = copiar(a.Fim)
		}
	}
	if t.Recorrencia == nil && !t.DiaInteiro {
		return a, true, nil
	}
	ini, fim := diaParaDentro(a.Inicio, loc, true), diaParaDentro(a.Fim, loc, false)
	if ini != nil && fim != nil && fim.Antes(*ini) {
		ultimo := diaParaDentro(lim.Fim, loc, false)
		if ultimo == nil || (lim.Inicio != nil && ultimo.InicioEm(loc).Before(*lim.Inicio)) {
			return Periodo{}, true, ErrForaDoPeriodo{Limite: lim}
		}
		ini, fim = ultimo, ultimo
	}
	var r Periodo
	if ini != nil {
		v := ini.InicioEm(loc)
		r.Inicio = &v
	}
	if fim != nil {
		v := fim.FimEm(loc)
		r.Fim = &v
	}
	return r, true, nil
}

// diaParaDentro converte um instante no dia inteiro mais próximo para dentro do intervalo.
func diaParaDentro(t *time.Time, loc *time.Location, inicio bool) *datas.Data {
	if t == nil {
		return nil
	}
	d := datas.DeInstante(*t, loc)
	if inicio && !t.Equal(d.InicioEm(loc)) {
		d = d.Somar(1)
	}
	if !inicio && !t.Equal(d.FimEm(loc)) {
		d = d.Somar(-1)
	}
	return &d
}

// ajustesDaSubarvore lista as tarefas da subárvore que saem do limite herdado,
// propagando para baixo os períodos já ajustados dos nós fixos.
func ajustesDaSubarvore(raiz NoArvore, lim *Periodo, loc *time.Location, incluirRaiz bool) ([]Ajuste, error) {
	var ajustes []Ajuste
	var falha error
	var visitar func(n NoArvore, lim *Periodo, checar bool)
	visitar = func(n NoArvore, lim *Periodo, checar bool) {
		p := periodoProprio(n.Tarefa, loc)
		if checar && lim != nil {
			a, fora, err := ajustarAoLimite(n.Tarefa, p, *lim, loc)
			if err != nil && falha == nil {
				falha = err
			}
			if fora {
				ajustes = append(ajustes, Ajuste{TarefaID: n.ID, Codigo: n.Codigo, Nome: n.Nome, Atual: p, Ajustado: a})
				p = a
			}
		}
		prox := lim
		if n.DatasFixas {
			i := intersecao(lim, p)
			prox = &i
		}
		for _, f := range n.Filhos {
			visitar(f, prox, true)
		}
	}
	visitar(raiz, lim, incluirRaiz)
	return ajustes, falha
}

func tarefaDeEntrada(e EntradaTarefa) Tarefa {
	return Tarefa{Nome: e.Nome, Inicio: e.Inicio, Fim: e.Fim, InicioDia: e.InicioDia, FimDia: e.FimDia,
		DiaInteiro: e.DiaInteiro, DatasFixas: e.DatasFixas, Recorrencia: e.Recorrencia}
}

func entradaDe(t Tarefa) EntradaTarefa {
	return EntradaTarefa{
		Nome: t.Nome, Descricao: t.Descricao, Prioridade: t.Prioridade, OrigemID: t.OrigemID,
		CategoriaIDs: t.CategoriaIDs, Motivo: t.Motivo, Como: t.Como, Porque: t.Porque,
		Inicio: t.Inicio, Fim: t.Fim, InicioDia: t.InicioDia, FimDia: t.FimDia,
		DiaInteiro: t.DiaInteiro, DatasFixas: t.DatasFixas, Janelas: t.Janelas, Recorrencia: t.Recorrencia,
		Metas: t.Metas, ProgressoManual: t.ProgressoManual, LembreteMinutosAntes: t.LembreteMinutosAntes,
		LembreteDestino: t.LembreteDestino,
	}
}

func aplicarEdicao(e *EntradaTarefa, ed EdicaoTarefa) {
	definir(&e.Nome, ed.Nome)
	definir(&e.Descricao, ed.Descricao)
	definir(&e.Prioridade, ed.Prioridade)
	definir(&e.OrigemID, ed.OrigemID)
	definir(&e.CategoriaIDs, ed.CategoriaIDs)
	definir(&e.Motivo, ed.Motivo)
	definir(&e.Como, ed.Como)
	definir(&e.Porque, ed.Porque)
	definir(&e.Inicio, ed.Inicio)
	definir(&e.Fim, ed.Fim)
	definir(&e.InicioDia, ed.InicioDia)
	definir(&e.FimDia, ed.FimDia)
	definir(&e.DiaInteiro, ed.DiaInteiro)
	definir(&e.DatasFixas, ed.DatasFixas)
	definir(&e.Janelas, ed.Janelas)
	definir(&e.Recorrencia, ed.Recorrencia)
	definir(&e.Metas, ed.Metas)
	definir(&e.ProgressoManual, ed.ProgressoManual)
	definir(&e.LembreteMinutosAntes, ed.LembreteMinutosAntes)
	definir(&e.LembreteDestino, ed.LembreteDestino)
}

func definir[T any](campo *T, valor *T) {
	if valor != nil {
		*campo = *valor
	}
}

// aplicarAjuste grava o período ajustado no campo que a tarefa usa (regra, datas ou instantes).
func aplicarAjuste(e *EntradaTarefa, a Periodo, loc *time.Location) {
	data := func(t *time.Time) *datas.Data {
		if t == nil {
			return nil
		}
		d := datas.DeInstante(*t, loc)
		return &d
	}
	switch {
	case e.Recorrencia != nil:
		r := *e.Recorrencia
		if a.Inicio != nil {
			r.Inicio = *data(a.Inicio)
		}
		r.Fim = data(a.Fim)
		e.Recorrencia = &r
	case e.DiaInteiro:
		e.InicioDia, e.FimDia = data(a.Inicio), data(a.Fim)
	default:
		e.Inicio, e.Fim = copiar(a.Inicio), copiar(a.Fim)
	}
}

func (s *Servico) Editar(ctx context.Context, usuarioID, id uuid.UUID, ed EdicaoTarefa, confirmar bool) (Tarefa, error) {
	loc, err := s.fuso(ctx, usuarioID)
	if err != nil {
		return Tarefa{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Tarefa{}, err
	}
	defer tx.Rollback(ctx)
	if err := travarUsuario(ctx, tx, usuarioID); err != nil {
		return Tarefa{}, err
	}

	lista, err := carregarSubarvores(ctx, tx, usuarioID, `id = $2`, id)
	if err != nil {
		return Tarefa{}, fmt.Errorf("editar tarefa: %w", err)
	}
	arvore := montarArvore(lista, loc, nil)
	if len(arvore) == 0 {
		return Tarefa{}, ErrNaoEncontrado
	}
	raiz := arvore[0]

	e := entradaDe(raiz.Tarefa)
	aplicarEdicao(&e, ed)
	if err := validarEntrada(&e); err != nil {
		return Tarefa{}, err
	}
	if e.Recorrencia != nil && raiz.TemFilhos {
		return Tarefa{}, ErrRecorrenteSemFilhos
	}
	if ed.OrigemID != nil && e.OrigemID != nil {
		existe, err := origemExiste(ctx, tx, usuarioID, *e.OrigemID)
		if err != nil {
			return Tarefa{}, err
		}
		if !existe {
			return Tarefa{}, invalido("origem inexistente")
		}
	}

	var lim *Periodo
	if raiz.PaiID != nil {
		if lim, err = limiteSob(ctx, tx, usuarioID, *raiz.PaiID, loc); err != nil {
			return Tarefa{}, err
		}
	}
	editada := raiz
	editada.Tarefa = tarefaDeEntrada(e)
	if lim != nil {
		_, fora, err := ajustarAoLimite(editada.Tarefa, periodoProprio(editada.Tarefa, loc), *lim, loc)
		if err != nil {
			return Tarefa{}, err
		}
		if fora {
			return Tarefa{}, ErrForaDoPeriodo{Limite: *lim}
		}
	}
	ajustes, err := ajustesDaSubarvore(editada, lim, loc, false)
	if err != nil {
		return Tarefa{}, err
	}
	if len(ajustes) > 0 && !confirmar {
		return Tarefa{}, ErrConflitoPeriodo{Afetadas: ajustes}
	}

	agora := s.agora()
	if err := atualizarTarefa(ctx, tx, usuarioID, id, e, agora); err != nil {
		return Tarefa{}, fmt.Errorf("editar tarefa: %w", err)
	}
	if ed.Metas != nil {
		if err := substituirMetas(ctx, tx, id, e.Metas); err != nil {
			return Tarefa{}, fmt.Errorf("editar metas: %w", err)
		}
	}
	if ed.Janelas != nil {
		if err := substituirJanelas(ctx, tx, id, e.Janelas); err != nil {
			return Tarefa{}, fmt.Errorf("editar janelas: %w", err)
		}
	}
	if ed.CategoriaIDs != nil {
		ids := semRepetidas(e.CategoriaIDs)
		n, err := substituirCategorias(ctx, tx, usuarioID, id, ids)
		if err != nil {
			return Tarefa{}, fmt.Errorf("editar categorias: %w", err)
		}
		if n != int64(len(ids)) {
			return Tarefa{}, invalido("categoria inexistente")
		}
	}

	porID := map[uuid.UUID]*Tarefa{}
	for _, t := range lista {
		porID[t.ID] = t
	}
	for _, a := range ajustes {
		d := entradaDe(*porID[a.TarefaID])
		aplicarAjuste(&d, a.Ajustado, loc)
		if err := atualizarTarefa(ctx, tx, usuarioID, a.TarefaID, d, agora); err != nil {
			return Tarefa{}, fmt.Errorf("ajustar %s: %w", a.Codigo, err)
		}
	}

	if err := tx.Commit(ctx); err != nil {
		return Tarefa{}, err
	}
	return s.Obter(ctx, usuarioID, id)
}
