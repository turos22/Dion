package calendario

import (
	"testing"
	"time"

	"github.com/turos22/Dion/servidor/internal/datas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
)

func sp(t *testing.T) *time.Location {
	t.Helper()
	loc, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		t.Fatal(err)
	}
	return loc
}

func dz(dia int) datas.Data { return datas.Data{Ano: 2026, Mes: 12, Dia: dia} }

func ptr[T any](v T) *T { return &v }

func diaInteiro(ini, fim *datas.Data, loc *time.Location) tarefas.Tarefa {
	tf := tarefas.Tarefa{DiaInteiro: true, InicioDia: ini, FimDia: fim, CriadaEm: time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)}
	if ini != nil {
		tf.PeriodoEfetivo.Inicio = ptr(ini.InicioEm(loc))
	}
	if fim != nil {
		tf.PeriodoEfetivo.Fim = ptr(fim.FimEm(loc))
	}
	return tf
}

func TestFusoSaoPaulo(t *testing.T) {
	loc := sp(t)
	ini := time.Date(2026, 12, 24, 2, 30, 0, 0, time.UTC)
	fim := ini.Add(20 * time.Minute)
	c := Candidata{Tarefa: tarefas.Tarefa{Inicio: &ini, Fim: &fim, PeriodoEfetivo: tarefas.Periodo{Inicio: &ini, Fim: &fim}}}
	it, ok := AparecemNoDia(c, dz(23), loc)
	if !ok {
		t.Fatal("deveria aparecer em 23/12")
	}
	if it.Hora == nil || *it.Hora != (datas.HoraDoDia{Hora: 23, Minuto: 30}) {
		t.Fatalf("hora = %v", it.Hora)
	}
	if _, ok := AparecemNoDia(c, dz(24), loc); ok {
		t.Fatal("não deveria aparecer em 24/12 (dia UTC)")
	}
}

func TestPeriodoComJanela(t *testing.T) {
	loc := sp(t)
	c := Candidata{Tarefa: diaInteiro(ptr(dz(1)), ptr(dz(31)), loc), Janelas: []tarefas.Janela{{
		DiasSemana: []time.Weekday{time.Monday, time.Wednesday},
		Inicio:     datas.HoraDoDia{Hora: 19}, Fim: datas.HoraDoDia{Hora: 21},
	}}}
	it, ok := AparecemNoDia(c, dz(7), loc)
	if !ok || it.Hora == nil || *it.Hora != (datas.HoraDoDia{Hora: 19}) || it.HoraFim == nil || *it.HoraFim != (datas.HoraDoDia{Hora: 21}) {
		t.Fatalf("07/12: ok=%v item=%+v", ok, it)
	}
	if _, ok := AparecemNoDia(c, dz(8), loc); ok {
		t.Fatal("não deveria aparecer em 08/12 (terça)")
	}
}

func TestSoPrazo(t *testing.T) {
	loc := sp(t)
	tf := diaInteiro(nil, ptr(dz(24)), loc)
	tf.CriadaEm = dz(20).InicioEm(loc).Add(10 * time.Hour)
	c := Candidata{Tarefa: tf}
	for dia := 20; dia <= 24; dia++ {
		it, ok := AparecemNoDia(c, dz(dia), loc)
		if !ok {
			t.Fatalf("deveria aparecer em %d", dia)
		}
		if it.DiaDoPrazo != (dia == 24) {
			t.Fatalf("DiaDoPrazo em %d = %v", dia, it.DiaDoPrazo)
		}
	}
	for _, dia := range []int{19, 25} {
		if _, ok := AparecemNoDia(c, dz(dia), loc); ok {
			t.Fatalf("não deveria aparecer em %d", dia)
		}
	}
}

func TestSoInicio(t *testing.T) {
	loc := sp(t)
	c := Candidata{Tarefa: diaInteiro(ptr(dz(10)), nil, loc)}
	if _, ok := AparecemNoDia(c, dz(9), loc); ok {
		t.Fatal("não deveria aparecer antes do início")
	}
	for _, d := range []datas.Data{dz(10), dz(31), {Ano: 2027, Mes: 3, Dia: 1}} {
		if _, ok := AparecemNoDia(c, d, loc); !ok {
			t.Fatalf("deveria aparecer em %s", d)
		}
	}
}

func TestSemDataNuncaAparece(t *testing.T) {
	if _, ok := AparecemNoDia(Candidata{}, dz(7), sp(t)); ok {
		t.Fatal("tarefa sem data não vai para o calendário")
	}
}

func TestRecorrenteComMarcacao(t *testing.T) {
	loc := sp(t)
	r := &tarefas.Regra{Frequencia: tarefas.FrequenciaSemanal, Intervalo: 1, DiasSemana: []time.Weekday{time.Monday},
		Inicio: dz(1), Hora: &datas.HoraDoDia{Hora: 8}}
	c := Candidata{Tarefa: tarefas.Tarefa{Recorrencia: r},
		Ocorrencias: map[datas.Data]tarefas.EstadoOcorrencia{dz(7): tarefas.OcorrenciaFeita}}
	it, ok := AparecemNoDia(c, dz(7), loc)
	if !ok || it.Ocorrencia == nil || *it.Ocorrencia != tarefas.OcorrenciaFeita || it.Hora == nil || it.Hora.Hora != 8 {
		t.Fatalf("07/12: ok=%v item=%+v", ok, it)
	}
	it, ok = AparecemNoDia(c, dz(14), loc)
	if !ok || it.Ocorrencia == nil || *it.Ocorrencia != tarefas.OcorrenciaPendente {
		t.Fatalf("14/12: ok=%v item=%+v", ok, it)
	}
	if _, ok := AparecemNoDia(c, dz(8), loc); ok {
		t.Fatal("08/12 não é ocorrência")
	}
}

func TestOrdenar(t *testing.T) {
	oito := &datas.HoraDoDia{Hora: 8}
	itens := []Item{
		{Codigo: "D", Prioridade: tarefas.PrioridadeUrgente},
		{Codigo: "B", Hora: oito, Prioridade: tarefas.PrioridadeBaixa},
		{Codigo: "C", Hora: oito, Prioridade: tarefas.PrioridadeUrgente},
		{Codigo: "A", DiaInteiro: true, Prioridade: tarefas.PrioridadeBaixa},
	}
	Ordenar(itens)
	var got string
	for _, it := range itens {
		got += it.Codigo
	}
	if got != "ACBD" {
		t.Fatalf("ordem = %s, esperado ACBD", got)
	}
}
