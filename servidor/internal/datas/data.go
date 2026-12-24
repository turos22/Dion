package datas

import (
	"fmt"
	"time"
)

type Data struct {
	Ano int
	Mes time.Month
	Dia int
}

type HoraDoDia struct{ Hora, Minuto int }

func Analisar(s string) (Data, error) {
	t, err := time.Parse("2006-01-02", s)
	if err != nil {
		return Data{}, fmt.Errorf("data inválida %q: %w", s, err)
	}
	return Data{t.Year(), t.Month(), t.Day()}, nil
}

func AnalisarHora(s string) (HoraDoDia, error) {
	t, err := time.Parse("15:04", s)
	if err != nil {
		return HoraDoDia{}, fmt.Errorf("hora inválida %q: %w", s, err)
	}
	return HoraDoDia{t.Hour(), t.Minute()}, nil
}

func (d Data) String() string {
	return fmt.Sprintf("%04d-%02d-%02d", d.Ano, int(d.Mes), d.Dia)
}

func (d Data) utc() time.Time {
	return time.Date(d.Ano, d.Mes, d.Dia, 0, 0, 0, 0, time.UTC)
}

func (d Data) Somar(dias int) Data {
	t := d.utc().AddDate(0, 0, dias)
	return Data{t.Year(), t.Month(), t.Day()}
}

func (d Data) DiaDaSemana() time.Weekday { return d.utc().Weekday() }

func (d Data) Antes(o Data) bool { return d.utc().Before(o.utc()) }

func (d Data) InicioEm(loc *time.Location) time.Time {
	return time.Date(d.Ano, d.Mes, d.Dia, 0, 0, 0, 0, loc)
}

func (d Data) FimEm(loc *time.Location) time.Time {
	return d.Somar(1).InicioEm(loc).Add(-time.Nanosecond)
}

func DeInstante(t time.Time, loc *time.Location) Data {
	l := t.In(loc)
	return Data{l.Year(), l.Month(), l.Day()}
}
