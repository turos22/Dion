package calendario

import (
	"slices"
	"sort"
	"time"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/datas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
)

type Candidata struct {
	Tarefa      tarefas.Tarefa
	Janelas     []tarefas.Janela
	Ocorrencias map[datas.Data]tarefas.EstadoOcorrencia
	Caminho     []string
	Setor       cadastros.Setor
}

type Item struct {
	TarefaID        uuid.UUID
	Codigo, Nome    string
	Caminho         []string
	SetorID         uuid.UUID
	SetorNome       string
	SetorCor        *string
	Prioridade      tarefas.Prioridade
	DiaInteiro      bool
	Hora, HoraFim   *datas.HoraDoDia
	DiaDoPrazo      bool
	Atrasada        bool
	Ocorrencia      *tarefas.EstadoOcorrencia
	Progresso       int
	Fim             *time.Time
	Inicio          *time.Time
	Lembrete        *int
	LembreteDestino tarefas.DestinoLembrete
}

func horaLocal(t time.Time, loc *time.Location) *datas.HoraDoDia {
	l := t.In(loc)
	return &datas.HoraDoDia{Hora: l.Hour(), Minuto: l.Minute()}
}

func entre(d, ini, fim datas.Data) bool { return !d.Antes(ini) && !fim.Antes(d) }

func itemBase(c Candidata) Item {
	t := c.Tarefa
	return Item{
		TarefaID: t.ID, Codigo: t.Codigo, Nome: t.Nome, Caminho: c.Caminho,
		SetorID: t.SetorID, SetorNome: c.Setor.Nome, SetorCor: c.Setor.Cor,
		Prioridade: t.Prioridade, DiaInteiro: t.DiaInteiro, Progresso: t.Progresso,
		Fim: t.PeriodoEfetivo.Fim, Lembrete: t.LembreteMinutosAntes,
		LembreteDestino: t.LembreteDestino,
	}
}

func AparecemNoDia(c Candidata, d datas.Data, loc *time.Location) (Item, bool) {
	t := c.Tarefa
	it := itemBase(c)
	if r := t.Recorrencia; r != nil {
		if len(r.Ocorrencias(d, d)) == 0 {
			return Item{}, false
		}
		estado, ok := c.Ocorrencias[d]
		if !ok {
			estado = tarefas.OcorrenciaPendente
		}
		it.Ocorrencia = &estado
		it.Hora, it.HoraFim = r.Hora, r.HoraFim
		it.DiaInteiro = r.Hora == nil
		if r.Hora != nil {
			i := time.Date(d.Ano, d.Mes, d.Dia, r.Hora.Hora, r.Hora.Minuto, 0, 0, loc)
			it.Inicio = &i
		}
		return it, true
	}
	p := t.PeriodoEfetivo
	if !t.DiaInteiro {
		it.Inicio = p.Inicio
	}
	switch {
	case p.Inicio != nil && p.Fim != nil:
		di, df := datas.DeInstante(*p.Inicio, loc), datas.DeInstante(*p.Fim, loc)
		if !entre(d, di, df) {
			return Item{}, false
		}
		it.DiaDoPrazo = d == df
		if len(c.Janelas) > 0 {
			i := slices.IndexFunc(c.Janelas, func(j tarefas.Janela) bool { return slices.Contains(j.DiasSemana, d.DiaDaSemana()) })
			if i < 0 {
				return Item{}, false
			}
			j := c.Janelas[i]
			it.Hora, it.HoraFim = &j.Inicio, &j.Fim
			it.DiaInteiro = false
			return it, true
		}
		if !t.DiaInteiro {
			if d == di {
				it.Hora = horaLocal(*p.Inicio, loc)
			}
			if d == df {
				it.HoraFim = horaLocal(*p.Fim, loc)
			}
		}
	case p.Fim != nil:
		df := datas.DeInstante(*p.Fim, loc)
		if !entre(d, datas.DeInstante(t.CriadaEm, loc), df) {
			return Item{}, false
		}
		it.DiaDoPrazo = d == df
		if !t.DiaInteiro && it.DiaDoPrazo {
			it.HoraFim = horaLocal(*p.Fim, loc)
		}
	case p.Inicio != nil:
		di := datas.DeInstante(*p.Inicio, loc)
		if d.Antes(di) {
			return Item{}, false
		}
		if !t.DiaInteiro && d == di {
			it.Hora = horaLocal(*p.Inicio, loc)
		}
	default:
		return Item{}, false
	}
	return it, true
}

var pesoPrioridade = map[tarefas.Prioridade]int{
	tarefas.PrioridadeBaixa: 0, tarefas.PrioridadeMedia: 1, tarefas.PrioridadeAlta: 2, tarefas.PrioridadeUrgente: 3,
}

func Ordenar(itens []Item) {
	sort.SliceStable(itens, func(i, j int) bool {
		a, b := itens[i], itens[j]
		if a.DiaInteiro != b.DiaInteiro {
			return a.DiaInteiro
		}
		if (a.Hora == nil) != (b.Hora == nil) {
			return a.Hora != nil
		}
		if a.Hora != nil {
			ma, mb := a.Hora.Hora*60+a.Hora.Minuto, b.Hora.Hora*60+b.Hora.Minuto
			if ma != mb {
				return ma < mb
			}
		}
		if pa, pb := pesoPrioridade[a.Prioridade], pesoPrioridade[b.Prioridade]; pa != pb {
			return pa > pb
		}
		return a.Codigo < b.Codigo
	})
}
