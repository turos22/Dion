package tarefas

import (
	"errors"
	"testing"
	"time"
)

func dia(d int) *time.Time {
	t := time.Date(2026, 12, d, 0, 0, 0, 0, time.UTC)
	return &t
}

func jan02() *time.Time {
	t := time.Date(2027, 1, 2, 0, 0, 0, 0, time.UTC)
	return &t
}

func igual(a, b *time.Time) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.Equal(*b)
}

func igualP(a, b Periodo) bool { return igual(a.Inicio, b.Inicio) && igual(a.Fim, b.Fim) }

func TestPeriodoDerivado(t *testing.T) {
	got := PeriodoDerivado([]Periodo{{dia(10), dia(12)}, {dia(5), dia(8)}, {nil, dia(20)}})
	if !igualP(got, Periodo{dia(5), dia(20)}) {
		t.Errorf("got %+v", got)
	}
	if got := PeriodoDerivado(nil); got.Inicio != nil || got.Fim != nil {
		t.Errorf("vazio: %+v", got)
	}
}

func TestValidarDentro(t *testing.T) {
	limite := Periodo{dia(1), dia(31)}
	casos := []struct {
		nome string
		p    Periodo
		erro bool
	}{
		{"dentro", Periodo{dia(5), dia(10)}, false},
		{"sem fim", Periodo{dia(5), nil}, false},
		{"vazio", Periodo{nil, nil}, false},
		{"fora", Periodo{dia(5), jan02()}, true},
	}
	for _, c := range casos {
		err := ValidarDentro(c.p, limite)
		if !c.erro {
			if err != nil {
				t.Errorf("%s: %v", c.nome, err)
			}
			continue
		}
		var e ErrForaDoPeriodo
		if !errors.As(err, &e) || !igualP(e.Limite, limite) {
			t.Errorf("%s: erro %v", c.nome, err)
		}
	}
}

func TestAjustar(t *testing.T) {
	limite := Periodo{dia(1), dia(20)}
	casos := []struct{ p, quer Periodo }{
		{Periodo{dia(15), dia(25)}, Periodo{dia(15), dia(20)}},
		{Periodo{dia(22), dia(25)}, Periodo{dia(20), dia(20)}},
		{Periodo{nil, dia(25)}, Periodo{nil, dia(20)}},
	}
	for i, c := range casos {
		if got := Ajustar(c.p, limite); !igualP(got, c.quer) {
			t.Errorf("caso %d: got %+v %+v", i, got.Inicio, got.Fim)
		}
	}
}

func TestValidarPeriodoInvertido(t *testing.T) {
	if err := ValidarPeriodo(Periodo{dia(10), dia(5)}); !errors.Is(err, ErrPeriodoInvertido) {
		t.Errorf("got %v", err)
	}
	if err := ValidarPeriodo(Periodo{dia(5), dia(10)}); err != nil {
		t.Error(err)
	}
}
