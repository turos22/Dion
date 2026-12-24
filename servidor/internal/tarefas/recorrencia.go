package tarefas

import (
	"errors"
	"fmt"
	"time"

	"github.com/turos22/Dion/servidor/internal/datas"
)

type Frequencia string

const (
	FrequenciaDiaria  Frequencia = "diaria"
	FrequenciaSemanal Frequencia = "semanal"
	FrequenciaMensal  Frequencia = "mensal"
)

var ErrRegraInvalida = errors.New("regra de recorrência inválida")

type Regra struct {
	Frequencia Frequencia
	Intervalo  int
	DiasSemana []time.Weekday
	DiaMes     int
	Inicio     datas.Data
	Fim        *datas.Data
	Hora       *datas.HoraDoDia
	HoraFim    *datas.HoraDoDia
}

func (r Regra) Validar() error {
	invalida := func(motivo string) error { return fmt.Errorf("%w: %s", ErrRegraInvalida, motivo) }
	switch r.Frequencia {
	case FrequenciaDiaria, FrequenciaSemanal, FrequenciaMensal:
	default:
		return invalida("frequência desconhecida")
	}
	if r.Intervalo < 1 {
		return invalida("intervalo deve ser pelo menos 1")
	}
	if r.Frequencia == FrequenciaSemanal && len(r.DiasSemana) == 0 {
		return invalida("recorrência semanal exige dias da semana")
	}
	if r.Frequencia == FrequenciaMensal && (r.DiaMes < 1 || r.DiaMes > 31) {
		return invalida("dia do mês deve estar entre 1 e 31")
	}
	if r.Fim != nil && r.Fim.Antes(r.Inicio) {
		return invalida("fim anterior ao início")
	}
	if r.HoraFim != nil {
		if r.Hora == nil {
			return invalida("hora de fim sem hora de início")
		}
		if minutos(*r.HoraFim) < minutos(*r.Hora) {
			return invalida("hora de fim anterior à hora de início")
		}
	}
	return nil
}

func minutos(h datas.HoraDoDia) int { return h.Hora*60 + h.Minuto }

func diasDesde(base, d datas.Data) int {
	a := time.Date(base.Ano, base.Mes, base.Dia, 0, 0, 0, 0, time.UTC)
	b := time.Date(d.Ano, d.Mes, d.Dia, 0, 0, 0, 0, time.UTC)
	return int(b.Sub(a).Hours() / 24)
}

func (r Regra) Ocorrencias(de, ate datas.Data) []datas.Data {
	if r.Intervalo < 1 {
		return nil
	}
	if de.Antes(r.Inicio) {
		de = r.Inicio
	}
	if r.Fim != nil && r.Fim.Antes(ate) {
		ate = *r.Fim
	}
	if ate.Antes(de) {
		return nil
	}
	var res []datas.Data
	switch r.Frequencia {
	case FrequenciaDiaria:
		for d := de; !ate.Antes(d); d = d.Somar(1) {
			if diasDesde(r.Inicio, d)%r.Intervalo == 0 {
				res = append(res, d)
			}
		}
	case FrequenciaSemanal:
		segunda := r.Inicio.Somar(-((int(r.Inicio.DiaDaSemana()) + 6) % 7))
		for d := de; !ate.Antes(d); d = d.Somar(1) {
			semana := diasDesde(segunda, d) / 7
			if semana%r.Intervalo != 0 {
				continue
			}
			for _, w := range r.DiasSemana {
				if d.DiaDaSemana() == w {
					res = append(res, d)
					break
				}
			}
		}
	case FrequenciaMensal:
		mesInicio := r.Inicio.Ano*12 + int(r.Inicio.Mes) - 1
		mesAte := ate.Ano*12 + int(ate.Mes) - 1
		for m := mesInicio; m <= mesAte; m += r.Intervalo {
			ano, mes := m/12, time.Month(m%12+1)
			ultimo := time.Date(ano, mes+1, 0, 0, 0, 0, 0, time.UTC).Day()
			dia := min(r.DiaMes, ultimo)
			d := datas.Data{Ano: ano, Mes: mes, Dia: dia}
			if d.Antes(de) || ate.Antes(d) {
				continue
			}
			res = append(res, d)
		}
	}
	return res
}
