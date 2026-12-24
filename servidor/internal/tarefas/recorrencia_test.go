package tarefas

import (
	"errors"
	"reflect"
	"testing"
	"time"

	"github.com/turos22/Dion/servidor/internal/datas"
)

func d(t *testing.T, s string) datas.Data {
	t.Helper()
	v, err := datas.Analisar(s)
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func ds(t *testing.T, ss ...string) []datas.Data {
	var r []datas.Data
	for _, s := range ss {
		r = append(r, d(t, s))
	}
	return r
}

func confere(t *testing.T, obtido, esperado []datas.Data) {
	t.Helper()
	if !reflect.DeepEqual(obtido, esperado) {
		t.Fatalf("obtido %v, esperado %v", obtido, esperado)
	}
}

func TestDiariaIntervalo2(t *testing.T) {
	r := Regra{Frequencia: FrequenciaDiaria, Intervalo: 2, Inicio: d(t, "2026-12-01")}
	confere(t, r.Ocorrencias(d(t, "2026-12-01"), d(t, "2026-12-07")),
		ds(t, "2026-12-01", "2026-12-03", "2026-12-05", "2026-12-07"))
}

func TestSemanalSegQuaQuinzenal(t *testing.T) {
	r := Regra{Frequencia: FrequenciaSemanal, Intervalo: 2, Inicio: d(t, "2026-12-02"),
		DiasSemana: []time.Weekday{time.Monday, time.Wednesday}}
	confere(t, r.Ocorrencias(d(t, "2026-12-01"), d(t, "2026-12-31")),
		ds(t, "2026-12-02", "2026-12-14", "2026-12-16", "2026-12-28", "2026-12-30"))
}

func TestMensalDia31(t *testing.T) {
	r := Regra{Frequencia: FrequenciaMensal, Intervalo: 1, DiaMes: 31, Inicio: d(t, "2027-01-31")}
	confere(t, r.Ocorrencias(d(t, "2027-01-01"), d(t, "2027-04-30")),
		ds(t, "2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"))
}

func TestRespeitaFim(t *testing.T) {
	fim := d(t, "2026-12-03")
	r := Regra{Frequencia: FrequenciaDiaria, Intervalo: 1, Inicio: d(t, "2026-12-01"), Fim: &fim}
	confere(t, r.Ocorrencias(d(t, "2026-12-01"), d(t, "2026-12-10")),
		ds(t, "2026-12-01", "2026-12-02", "2026-12-03"))
}

func TestValidarRegra(t *testing.T) {
	ini := d(t, "2026-12-10")
	antes := d(t, "2026-12-09")
	h10, h9 := datas.HoraDoDia{Hora: 10}, datas.HoraDoDia{Hora: 9}
	base := Regra{Frequencia: FrequenciaDiaria, Intervalo: 1, Inicio: ini}
	if err := base.Validar(); err != nil {
		t.Fatalf("regra válida rejeitada: %v", err)
	}
	casos := map[string]Regra{
		"intervalo zero":      {Frequencia: FrequenciaDiaria, Intervalo: 0, Inicio: ini},
		"semanal sem dias":    {Frequencia: FrequenciaSemanal, Intervalo: 1, Inicio: ini},
		"mensal dia 0":        {Frequencia: FrequenciaMensal, Intervalo: 1, DiaMes: 0, Inicio: ini},
		"mensal dia 32":       {Frequencia: FrequenciaMensal, Intervalo: 1, DiaMes: 32, Inicio: ini},
		"fim antes do início": {Frequencia: FrequenciaDiaria, Intervalo: 1, Inicio: ini, Fim: &antes},
		"hora fim sem hora":   {Frequencia: FrequenciaDiaria, Intervalo: 1, Inicio: ini, HoraFim: &h10},
		"hora fim antes":      {Frequencia: FrequenciaDiaria, Intervalo: 1, Inicio: ini, Hora: &h10, HoraFim: &h9},
	}
	for nome, r := range casos {
		if err := r.Validar(); !errors.Is(err, ErrRegraInvalida) {
			t.Errorf("%s: esperava ErrRegraInvalida, obtido %v", nome, err)
		}
	}
}
