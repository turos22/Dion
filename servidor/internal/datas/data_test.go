package datas

import (
	"testing"
	"time"
)

func TestDataSomarViraMesEAno(t *testing.T) {
	casos := []struct {
		entrada string
		dias    int
		quer    string
	}{
		{"2026-12-31", 1, "2027-01-01"},
		{"2028-02-28", 1, "2028-02-29"},
	}
	for _, c := range casos {
		d, err := Analisar(c.entrada)
		if err != nil {
			t.Fatal(err)
		}
		if got := d.Somar(c.dias).String(); got != c.quer {
			t.Errorf("%s + %d = %s, quer %s", c.entrada, c.dias, got, c.quer)
		}
	}
}

func TestDataFimEmFuso(t *testing.T) {
	sp, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		t.Fatal(err)
	}
	d, _ := Analisar("2026-12-24")
	got := d.FimEm(sp).UTC()
	quer := time.Date(2026, 12, 25, 2, 59, 59, 999999999, time.UTC)
	if !got.Equal(quer) {
		t.Errorf("FimEm = %s, quer %s", got, quer)
	}
	if ini := d.InicioEm(sp).UTC(); !ini.Equal(time.Date(2026, 12, 24, 3, 0, 0, 0, time.UTC)) {
		t.Errorf("InicioEm = %s", ini)
	}
}

func TestDataAnalisarInvalida(t *testing.T) {
	for _, s := range []string{"", "2026-13-01", "24/12/2026"} {
		if _, err := Analisar(s); err == nil {
			t.Errorf("Analisar(%q) deveria falhar", s)
		}
	}
}

func TestDataDiaDaSemanaAntesDeInstante(t *testing.T) {
	d, _ := Analisar("2026-12-24")
	if d.DiaDaSemana() != time.Thursday {
		t.Errorf("dia da semana = %s", d.DiaDaSemana())
	}
	if !d.Antes(d.Somar(1)) || d.Antes(d) {
		t.Error("Antes incorreto")
	}
	sp, _ := time.LoadLocation("America/Sao_Paulo")
	inst := time.Date(2026, 12, 25, 2, 30, 0, 0, time.UTC)
	if got := DeInstante(inst, sp); got != d {
		t.Errorf("DeInstante = %s, quer %s", got, d)
	}
}

func TestAnalisarHora(t *testing.T) {
	h, err := AnalisarHora("15:04")
	if err != nil || h != (HoraDoDia{15, 4}) {
		t.Errorf("got %v, %v", h, err)
	}
	if _, err := AnalisarHora("25:00"); err == nil {
		t.Error("deveria falhar")
	}
}
