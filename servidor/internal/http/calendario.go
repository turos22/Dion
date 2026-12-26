package http

import (
	"context"
	"sort"
	"time"

	"github.com/turos22/Dion/servidor/internal/calendario"
)

func itemAPI(it calendario.Item) Item {
	cam := it.Caminho
	if cam == nil {
		cam = []string{}
	}
	a := Item{
		TarefaId: it.TarefaID, Codigo: it.Codigo, Nome: it.Nome, Caminho: cam, SetorId: it.SetorID,
		SetorNome: it.SetorNome, SetorCor: it.SetorCor, Prioridade: Prioridade(it.Prioridade), DiaInteiro: it.DiaInteiro,
		Hora: horaAPI(it.Hora), HoraFim: horaAPI(it.HoraFim), DiaDoPrazo: it.DiaDoPrazo, Atrasada: it.Atrasada,
		Progresso: it.Progresso, Fim: it.Fim, Inicio: it.Inicio, LembreteMinutosAntes: it.Lembrete,
		LembreteDestino: DestinoLembrete(it.LembreteDestino),
	}
	if it.Ocorrencia != nil {
		o := EstadoOcorrencia(*it.Ocorrencia)
		a.Ocorrencia = &o
	}
	return a
}

func (s *servidor) ObterHoje(ctx context.Context, _ ObterHojeRequestObject) (ObterHojeResponseObject, error) {
	h, err := s.d.Calendario.Hoje(ctx, UsuarioDe(ctx))
	if err != nil {
		return nil, err
	}
	return ObterHoje200JSONResponse(Hoje{Data: h.Data.String(), Atrasadas: converter(h.Atrasadas, itemAPI),
		DoDia: converter(h.DoDia, itemAPI)}), nil
}

func (s *servidor) CalendarioDia(ctx context.Context, r CalendarioDiaRequestObject) (CalendarioDiaResponseObject, error) {
	d, err := lerData(&r.Data, "data")
	if err != nil {
		return nil, err
	}
	l, err := s.d.Calendario.Dia(ctx, UsuarioDe(ctx), *d)
	if err != nil {
		return nil, err
	}
	return CalendarioDia200JSONResponse(converter(l, itemAPI)), nil
}

func (s *servidor) CalendarioMes(ctx context.Context, r CalendarioMesRequestObject) (CalendarioMesResponseObject, error) {
	if r.Mes < 1 || r.Mes > 12 || r.Ano < 1 || r.Ano > 9999 {
		return nil, invalido("ano/mês")
	}
	m, err := s.d.Calendario.Mes(ctx, UsuarioDe(ctx), r.Ano, time.Month(r.Mes))
	if err != nil {
		return nil, err
	}
	dias := make([]DiaDoMes, 0, len(m))
	for d, itens := range m {
		dias = append(dias, DiaDoMes{Data: d.String(), Itens: converter(itens, itemAPI)})
	}
	sort.Slice(dias, func(i, j int) bool { return dias[i].Data < dias[j].Data })
	return CalendarioMes200JSONResponse(dias), nil
}

func (s *servidor) EmAberto(ctx context.Context, _ EmAbertoRequestObject) (EmAbertoResponseObject, error) {
	l, err := s.d.Calendario.EmAberto(ctx, UsuarioDe(ctx))
	if err != nil {
		return nil, err
	}
	return EmAberto200JSONResponse(converter(l, itemAPI)), nil
}
