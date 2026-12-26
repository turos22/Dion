package http

import (
	"context"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/datas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
)

func invalido(campo string) error { return fmt.Errorf("%w: %s", errValidacao, campo) }

func formatarHora(h datas.HoraDoDia) Hora { return fmt.Sprintf("%02d:%02d", h.Hora, h.Minuto) }

func dataAPI(d *datas.Data) *Data {
	if d == nil {
		return nil
	}
	s := d.String()
	return &s
}

func horaAPI(h *datas.HoraDoDia) *Hora {
	if h == nil {
		return nil
	}
	s := formatarHora(*h)
	return &s
}

func lerData(s *Data, campo string) (*datas.Data, error) {
	if s == nil {
		return nil, nil
	}
	d, err := datas.Analisar(*s)
	if err != nil {
		return nil, invalido(campo)
	}
	return &d, nil
}

func lerHora(s *Hora, campo string) (*datas.HoraDoDia, error) {
	if s == nil {
		return nil, nil
	}
	h, err := datas.AnalisarHora(*s)
	if err != nil {
		return nil, invalido(campo)
	}
	return &h, nil
}

func diasAPI(d []time.Weekday) []DiaSemana {
	return converter(d, func(w time.Weekday) DiaSemana { return int(w) })
}

func diasDominio(d []DiaSemana) []time.Weekday {
	return converter(d, func(w DiaSemana) time.Weekday { return time.Weekday(w) })
}

func regraAPI(r *tarefas.Regra) *Regra {
	if r == nil {
		return nil
	}
	a := Regra{Frequencia: RegraFrequencia(r.Frequencia), Intervalo: r.Intervalo, Inicio: r.Inicio.String(),
		Fim: dataAPI(r.Fim), Hora: horaAPI(r.Hora), HoraFim: horaAPI(r.HoraFim)}
	if len(r.DiasSemana) > 0 {
		d := diasAPI(r.DiasSemana)
		a.DiasSemana = &d
	}
	if r.DiaMes != 0 {
		d := r.DiaMes
		a.DiaMes = &d
	}
	return &a
}

func regraDominio(r *Regra) (*tarefas.Regra, error) {
	if r == nil {
		return nil, nil
	}
	ini, err := lerData(&r.Inicio, "recorrencia.inicio")
	if err != nil {
		return nil, err
	}
	d := tarefas.Regra{Frequencia: tarefas.Frequencia(r.Frequencia), Intervalo: r.Intervalo, Inicio: *ini}
	if d.Fim, err = lerData(r.Fim, "recorrencia.fim"); err != nil {
		return nil, err
	}
	if d.Hora, err = lerHora(r.Hora, "recorrencia.hora"); err != nil {
		return nil, err
	}
	if d.HoraFim, err = lerHora(r.HoraFim, "recorrencia.hora_fim"); err != nil {
		return nil, err
	}
	if r.DiasSemana != nil {
		d.DiasSemana = diasDominio(*r.DiasSemana)
	}
	if r.DiaMes != nil {
		d.DiaMes = *r.DiaMes
	}
	return &d, nil
}

func janelasDominio(l []Janela) ([]tarefas.Janela, error) {
	r := make([]tarefas.Janela, 0, len(l))
	for _, j := range l {
		ini, err := lerHora(&j.Inicio, "janelas.inicio")
		if err != nil {
			return nil, err
		}
		fim, err := lerHora(&j.Fim, "janelas.fim")
		if err != nil {
			return nil, err
		}
		r = append(r, tarefas.Janela{DiasSemana: diasDominio(j.DiasSemana), Inicio: *ini, Fim: *fim})
	}
	return r, nil
}

func metasDominio(l []EntradaMeta) []tarefas.Meta {
	return converter(l, func(m EntradaMeta) tarefas.Meta {
		d := tarefas.Meta{Texto: m.Texto}
		if m.Id != nil {
			d.ID = *m.Id
		}
		if m.Feita != nil {
			d.Feita = *m.Feita
		}
		return d
	})
}

func tarefaAPI(t tarefas.Tarefa) Tarefa {
	cats := t.CategoriaIDs
	if cats == nil {
		cats = []uuid.UUID{}
	}
	return Tarefa{
		Id: t.ID, Codigo: t.Codigo, SetorId: t.SetorID, PaiId: t.PaiID, Nome: t.Nome, Descricao: t.Descricao,
		Prioridade: Prioridade(t.Prioridade), OrigemId: t.OrigemID, CategoriaIds: cats,
		Motivo: t.Motivo, Como: t.Como, Porque: t.Porque, Inicio: t.Inicio, Fim: t.Fim,
		InicioDia: dataAPI(t.InicioDia), FimDia: dataAPI(t.FimDia), DiaInteiro: t.DiaInteiro, DatasFixas: t.DatasFixas,
		Janelas: converter(t.Janelas, func(j tarefas.Janela) Janela {
			return Janela{DiasSemana: diasAPI(j.DiasSemana), Inicio: formatarHora(j.Inicio), Fim: formatarHora(j.Fim)}
		}),
		Recorrencia: regraAPI(t.Recorrencia),
		Metas: converter(t.Metas, func(m tarefas.Meta) Meta {
			return Meta{Id: m.ID, Texto: m.Texto, Feita: m.Feita}
		}),
		ProgressoManual: t.ProgressoManual, LembreteMinutosAntes: t.LembreteMinutosAntes,
		LembreteDestino: DestinoLembrete(t.LembreteDestino),
		Estado:          EstadoTarefa(t.Estado), PeriodoEfetivo: periodoAPI(t.PeriodoEfetivo), Progresso: t.Progresso,
		TemFilhos: t.TemFilhos, CriadaEm: t.CriadaEm, AlteradaEm: t.AlteradaEm, ConcluidaEm: t.ConcluidaEm,
	}
}

func arvoreAPI(n tarefas.NoArvore) NoArvore {
	return NoArvore{Tarefa: tarefaAPI(n.Tarefa), Filhos: converter(n.Filhos, arvoreAPI)}
}

func valor[T any](p *T) T {
	var z T
	if p == nil {
		return z
	}
	return *p
}

func entradaDominio(b *EntradaTarefa) (tarefas.EntradaTarefa, error) {
	if err := exigir(b.Nome); err != nil {
		return tarefas.EntradaTarefa{}, err
	}
	e := tarefas.EntradaTarefa{
		SetorID: b.SetorId, PaiID: b.PaiId, Nome: b.Nome, Descricao: valor(b.Descricao),
		Prioridade: tarefas.Prioridade(valor(b.Prioridade)), OrigemID: b.OrigemId, CategoriaIDs: valor(b.CategoriaIds),
		Motivo: valor(b.Motivo), Como: valor(b.Como), Porque: valor(b.Porque), Inicio: b.Inicio, Fim: b.Fim,
		DiaInteiro: valor(b.DiaInteiro), DatasFixas: valor(b.DatasFixas),
		ProgressoManual: b.ProgressoManual, LembreteMinutosAntes: b.LembreteMinutosAntes,
		LembreteDestino: tarefas.DestinoLembrete(valor(b.LembreteDestino)),
	}
	var err error
	if e.InicioDia, err = lerData(b.InicioDia, "inicio_dia"); err != nil {
		return e, err
	}
	if e.FimDia, err = lerData(b.FimDia, "fim_dia"); err != nil {
		return e, err
	}
	if e.Recorrencia, err = regraDominio(b.Recorrencia); err != nil {
		return e, err
	}
	if e.Janelas, err = janelasDominio(valor(b.Janelas)); err != nil {
		return e, err
	}
	e.Metas = metasDominio(valor(b.Metas))
	return e, nil
}

func duplo[T any](p *T) **T {
	if p == nil {
		return nil
	}
	return &p
}

func edicaoDominio(b *EdicaoTarefa) (tarefas.EdicaoTarefa, error) {
	var ed tarefas.EdicaoTarefa
	if b.Nome != nil {
		if err := exigir(*b.Nome); err != nil {
			return ed, err
		}
	}
	ed.Nome, ed.Descricao, ed.Motivo, ed.Como, ed.Porque = b.Nome, b.Descricao, b.Motivo, b.Como, b.Porque
	ed.DiaInteiro, ed.DatasFixas, ed.CategoriaIDs = b.DiaInteiro, b.DatasFixas, b.CategoriaIds
	if b.Prioridade != nil {
		p := tarefas.Prioridade(*b.Prioridade)
		ed.Prioridade = &p
	}
	ed.OrigemID, ed.Inicio, ed.Fim = duplo(b.OrigemId), duplo(b.Inicio), duplo(b.Fim)
	ed.ProgressoManual, ed.LembreteMinutosAntes = duplo(b.ProgressoManual), duplo(b.LembreteMinutosAntes)
	if b.LembreteDestino != nil {
		d := tarefas.DestinoLembrete(*b.LembreteDestino)
		ed.LembreteDestino = &d
	}
	ini, err := lerData(b.InicioDia, "inicio_dia")
	if err != nil {
		return ed, err
	}
	fim, err := lerData(b.FimDia, "fim_dia")
	if err != nil {
		return ed, err
	}
	ed.InicioDia, ed.FimDia = duplo(ini), duplo(fim)
	r, err := regraDominio(b.Recorrencia)
	if err != nil {
		return ed, err
	}
	ed.Recorrencia = duplo(r)
	if b.Janelas != nil {
		j, err := janelasDominio(*b.Janelas)
		if err != nil {
			return ed, err
		}
		ed.Janelas = &j
	}
	if b.Metas != nil {
		m := metasDominio(*b.Metas)
		ed.Metas = &m
	}
	for _, c := range valor(b.Limpar) {
		var ocupado bool
		switch c {
		case OrigemId:
			ocupado, ed.OrigemID = ed.OrigemID != nil, new(*uuid.UUID)
		case Inicio:
			ocupado, ed.Inicio = ed.Inicio != nil, new(*time.Time)
		case Fim:
			ocupado, ed.Fim = ed.Fim != nil, new(*time.Time)
		case InicioDia:
			ocupado, ed.InicioDia = ed.InicioDia != nil, new(*datas.Data)
		case FimDia:
			ocupado, ed.FimDia = ed.FimDia != nil, new(*datas.Data)
		case Recorrencia:
			ocupado, ed.Recorrencia = ed.Recorrencia != nil, new(*tarefas.Regra)
		case ProgressoManual:
			ocupado, ed.ProgressoManual = ed.ProgressoManual != nil, new(*int)
		case LembreteMinutosAntes:
			ocupado, ed.LembreteMinutosAntes = ed.LembreteMinutosAntes != nil, new(*int)
		default:
			return ed, invalido("limpar: campo desconhecido " + string(c))
		}
		if ocupado {
			return ed, invalido("campo preenchido e em limpar ao mesmo tempo: " + string(c))
		}
	}
	return ed, nil
}

func (s *servidor) CriarTarefa(ctx context.Context, r CriarTarefaRequestObject) (CriarTarefaResponseObject, error) {
	e, err := entradaDominio(r.Body)
	if err != nil {
		return nil, err
	}
	t, err := s.d.Tarefas.Criar(ctx, UsuarioDe(ctx), e)
	if err != nil {
		return nil, err
	}
	return CriarTarefa201JSONResponse(tarefaAPI(t)), nil
}

func (s *servidor) ObterTarefa(ctx context.Context, r ObterTarefaRequestObject) (ObterTarefaResponseObject, error) {
	t, err := s.d.Tarefas.Obter(ctx, UsuarioDe(ctx), r.Id)
	if err != nil {
		return nil, err
	}
	return ObterTarefa200JSONResponse(tarefaAPI(t)), nil
}

func (s *servidor) EditarTarefa(ctx context.Context, r EditarTarefaRequestObject) (EditarTarefaResponseObject, error) {
	ed, err := edicaoDominio(r.Body)
	if err != nil {
		return nil, err
	}
	t, err := s.d.Tarefas.Editar(ctx, UsuarioDe(ctx), r.Id, ed, valor(r.Params.Confirmar))
	if err != nil {
		return nil, err
	}
	return EditarTarefa200JSONResponse(tarefaAPI(t)), nil
}

func (s *servidor) ExcluirTarefa(ctx context.Context, r ExcluirTarefaRequestObject) (ExcluirTarefaResponseObject, error) {
	if err := s.d.Tarefas.Excluir(ctx, UsuarioDe(ctx), r.Id); err != nil {
		return nil, err
	}
	return ExcluirTarefa204Response{}, nil
}

func (s *servidor) MoverTarefa(ctx context.Context, r MoverTarefaRequestObject) (MoverTarefaResponseObject, error) {
	t, err := s.d.Tarefas.Mover(ctx, UsuarioDe(ctx), r.Id, r.Body.PaiId, r.Body.SetorId)
	if err != nil {
		return nil, err
	}
	return MoverTarefa200JSONResponse(tarefaAPI(t)), nil
}

func (s *servidor) ConcluirTarefa(ctx context.Context, r ConcluirTarefaRequestObject) (ConcluirTarefaResponseObject, error) {
	t, err := s.d.Tarefas.Concluir(ctx, UsuarioDe(ctx), r.Id, valor(r.Params.Confirmar))
	if err != nil {
		return nil, err
	}
	return ConcluirTarefa200JSONResponse(tarefaAPI(t)), nil
}

func (s *servidor) CancelarTarefa(ctx context.Context, r CancelarTarefaRequestObject) (CancelarTarefaResponseObject, error) {
	t, err := s.d.Tarefas.Cancelar(ctx, UsuarioDe(ctx), r.Id)
	if err != nil {
		return nil, err
	}
	return CancelarTarefa200JSONResponse(tarefaAPI(t)), nil
}

func (s *servidor) ReabrirTarefa(ctx context.Context, r ReabrirTarefaRequestObject) (ReabrirTarefaResponseObject, error) {
	t, err := s.d.Tarefas.Reabrir(ctx, UsuarioDe(ctx), r.Id)
	if err != nil {
		return nil, err
	}
	return ReabrirTarefa200JSONResponse(tarefaAPI(t)), nil
}

func (s *servidor) MarcarOcorrencia(ctx context.Context, r MarcarOcorrenciaRequestObject) (MarcarOcorrenciaResponseObject, error) {
	d, err := lerData(&r.Data, "data")
	if err != nil {
		return nil, err
	}
	estado := tarefas.EstadoOcorrencia(strings.TrimSpace(string(r.Body.Estado)))
	switch estado {
	case tarefas.OcorrenciaFeita, tarefas.OcorrenciaPulada, tarefas.OcorrenciaPendente:
	default:
		return nil, invalido("estado")
	}
	if err := s.d.Tarefas.MarcarOcorrencia(ctx, UsuarioDe(ctx), r.Id, *d, estado); err != nil {
		return nil, err
	}
	return MarcarOcorrencia204Response{}, nil
}

func (s *servidor) ArvoreDoSetor(ctx context.Context, r ArvoreDoSetorRequestObject) (ArvoreDoSetorResponseObject, error) {
	u := UsuarioDe(ctx)
	if _, err := s.d.Cadastros.ObterSetor(ctx, u, r.Id); err != nil {
		return nil, err
	}
	l, err := s.d.Tarefas.Arvore(ctx, u, r.Id)
	if err != nil {
		return nil, err
	}
	return ArvoreDoSetor200JSONResponse(converter(l, arvoreAPI)), nil
}
