package tarefas

import (
	"errors"
	"time"
)

type Periodo struct{ Inicio, Fim *time.Time }

var ErrPeriodoInvertido = errors.New("o fim do período é anterior ao início")

type ErrForaDoPeriodo struct{ Limite Periodo }

func (ErrForaDoPeriodo) Error() string { return "período fora dos limites do período da tarefa pai" }

func ValidarPeriodo(p Periodo) error {
	if p.Inicio != nil && p.Fim != nil && p.Fim.Before(*p.Inicio) {
		return ErrPeriodoInvertido
	}
	return nil
}

func PeriodoDerivado(filhos []Periodo) Periodo {
	var r Periodo
	for _, f := range filhos {
		if f.Inicio != nil && (r.Inicio == nil || f.Inicio.Before(*r.Inicio)) {
			r.Inicio = f.Inicio
		}
		if f.Fim != nil && (r.Fim == nil || f.Fim.After(*r.Fim)) {
			r.Fim = f.Fim
		}
	}
	return r
}

func dentro(t *time.Time, limite Periodo) bool {
	if t == nil {
		return true
	}
	if limite.Inicio != nil && t.Before(*limite.Inicio) {
		return false
	}
	if limite.Fim != nil && t.After(*limite.Fim) {
		return false
	}
	return true
}

func ValidarDentro(p, limite Periodo) error {
	if !dentro(p.Inicio, limite) || !dentro(p.Fim, limite) {
		return ErrForaDoPeriodo{Limite: limite}
	}
	return nil
}

func prender(t *time.Time, limite Periodo) *time.Time {
	if t == nil {
		return nil
	}
	v := *t
	if limite.Inicio != nil && v.Before(*limite.Inicio) {
		v = *limite.Inicio
	}
	if limite.Fim != nil && v.After(*limite.Fim) {
		v = *limite.Fim
	}
	return &v
}

func Ajustar(p, limite Periodo) Periodo {
	r := Periodo{Inicio: prender(p.Inicio, limite), Fim: prender(p.Fim, limite)}
	if r.Inicio != nil && r.Fim != nil && r.Inicio.After(*r.Fim) {
		r.Inicio = r.Fim
	}
	return r
}
