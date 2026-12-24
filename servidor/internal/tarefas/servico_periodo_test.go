package tarefas

import (
	"context"
	"errors"
	"testing"
	"time"

	"github.com/turos22/Dion/servidor/internal/datas"
)

var saoPaulo, _ = time.LoadLocation("America/Sao_Paulo")

func dez(dia int) *datas.Data { return &datas.Data{Ano: 2026, Mes: 12, Dia: dia} }
func jan(dia int) *datas.Data { return &datas.Data{Ano: 2027, Mes: 1, Dia: dia} }

func pp[T any](v T) **T { p := &v; return &p }

func diaInteiro(ini, fim *datas.Data, fixas bool) EntradaTarefa {
	return EntradaTarefa{DiaInteiro: true, InicioDia: ini, FimDia: fim, DatasFixas: fixas}
}

func conferirPeriodo(t *testing.T, p Periodo, ini, fim *datas.Data) {
	t.Helper()
	ei, ef := ini.InicioEm(saoPaulo), fim.FimEm(saoPaulo)
	if p.Inicio == nil || p.Fim == nil || !p.Inicio.Equal(ei) || !p.Fim.Equal(ef) {
		t.Fatalf("período: esperava [%v, %v], veio [%v, %v]", ei, ef, p.Inicio, p.Fim)
	}
}

func TestFilhoForaDoPaiFixo(t *testing.T) {
	a := novoAmbiente(t)
	pe := diaInteiro(dez(1), dez(31), true)
	pe.SetorID = &a.act
	pai := a.criar(t, pe)
	f := diaInteiro(dez(5), jan(5), false)
	f.Nome, f.PaiID = "f", &pai.ID
	var fora ErrForaDoPeriodo
	if _, err := a.s.Criar(context.Background(), a.u, f); !errors.As(err, &fora) {
		t.Fatalf("esperava ErrForaDoPeriodo, veio %v", err)
	}
}

func TestNetoValidaContraAvoFixo(t *testing.T) {
	a := novoAmbiente(t)
	ae := diaInteiro(dez(1), dez(31), true)
	ae.SetorID = &a.act
	avo := a.criar(t, ae)
	pai := a.criar(t, EntradaTarefa{PaiID: &avo.ID})
	n := diaInteiro(dez(20), jan(2), false)
	n.Nome, n.PaiID = "n", &pai.ID
	var fora ErrForaDoPeriodo
	if _, err := a.s.Criar(context.Background(), a.u, n); !errors.As(err, &fora) {
		t.Fatalf("esperava ErrForaDoPeriodo, veio %v", err)
	}
}

func TestPeriodoDerivadoNaLeitura(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	pai := a.criar(t, EntradaTarefa{SetorID: &a.act})
	f1 := diaInteiro(dez(10), dez(12), false)
	f1.PaiID = &pai.ID
	a.criar(t, f1)
	f2 := diaInteiro(dez(5), dez(8), false)
	f2.PaiID = &pai.ID
	filho2 := a.criar(t, f2)
	o, err := a.s.Obter(ctx, a.u, pai.ID)
	if err != nil {
		t.Fatal(err)
	}
	conferirPeriodo(t, o.PeriodoEfetivo, dez(5), dez(12))

	if _, err := a.s.Editar(ctx, a.u, filho2.ID, EdicaoTarefa{InicioDia: pp(*dez(1)), FimDia: pp(*dez(2))}, false); err != nil {
		t.Fatal(err)
	}
	o, err = a.s.Obter(ctx, a.u, pai.ID)
	if err != nil {
		t.Fatal(err)
	}
	conferirPeriodo(t, o.PeriodoEfetivo, dez(1), dez(12))
}

func cenarioEncolher(t *testing.T) (ambiente, Tarefa, Tarefa) {
	a := novoAmbiente(t)
	pe := diaInteiro(dez(1), dez(31), true)
	pe.SetorID = &a.act
	pai := a.criar(t, pe)
	f := diaInteiro(dez(20), dez(25), false)
	f.PaiID = &pai.ID
	return a, pai, a.criar(t, f)
}

func TestEncolherSemConfirmar(t *testing.T) {
	a, pai, filho := cenarioEncolher(t)
	ctx := context.Background()
	_, err := a.s.Editar(ctx, a.u, pai.ID, EdicaoTarefa{FimDia: pp(*dez(15))}, false)
	var conflito ErrConflitoPeriodo
	if !errors.As(err, &conflito) {
		t.Fatalf("esperava ErrConflitoPeriodo, veio %v", err)
	}
	if len(conflito.Afetadas) != 1 || conflito.Afetadas[0].TarefaID != filho.ID || conflito.Afetadas[0].Codigo != filho.Codigo {
		t.Fatalf("afetadas: %+v", conflito.Afetadas)
	}
	conferirPeriodo(t, conflito.Afetadas[0].Atual, dez(20), dez(25))
	if d := datas.DeInstante(*conflito.Afetadas[0].Ajustado.Inicio, saoPaulo); d != *dez(15) {
		t.Fatalf("ajustado início: %v", d)
	}
	if d := datas.DeInstante(*conflito.Afetadas[0].Ajustado.Fim, saoPaulo); d != *dez(15) {
		t.Fatalf("ajustado fim: %v", d)
	}
	o, err := a.s.Obter(ctx, a.u, pai.ID)
	if err != nil {
		t.Fatal(err)
	}
	conferirPeriodo(t, o.PeriodoEfetivo, dez(1), dez(31))
	if *o.FimDia != *dez(31) {
		t.Fatalf("pai gravado: %v", o.FimDia)
	}
	f, err := a.s.Obter(ctx, a.u, filho.ID)
	if err != nil {
		t.Fatal(err)
	}
	if *f.InicioDia != *dez(20) || *f.FimDia != *dez(25) {
		t.Fatalf("filho gravado: %v–%v", f.InicioDia, f.FimDia)
	}
}

func TestEncolherConfirmado(t *testing.T) {
	a, pai, filho := cenarioEncolher(t)
	ctx := context.Background()
	if _, err := a.s.Editar(ctx, a.u, pai.ID, EdicaoTarefa{FimDia: pp(*dez(15))}, true); err != nil {
		t.Fatal(err)
	}
	p, err := a.s.Obter(ctx, a.u, pai.ID)
	if err != nil {
		t.Fatal(err)
	}
	f, err := a.s.Obter(ctx, a.u, filho.ID)
	if err != nil {
		t.Fatal(err)
	}
	conferirPeriodo(t, p.PeriodoEfetivo, dez(1), dez(15))
	if *f.InicioDia != *dez(15) || *f.FimDia != *dez(15) {
		t.Fatalf("filho: %v–%v", f.InicioDia, f.FimDia)
	}
}

func TestEncolherAjustaRecorrente(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	pe := diaInteiro(dez(1), dez(31), true)
	pe.SetorID = &a.act
	pai := a.criar(t, pe)
	rec := a.criar(t, EntradaTarefa{PaiID: &pai.ID, Recorrencia: &Regra{Frequencia: FrequenciaDiaria, Intervalo: 1, Inicio: *dez(20), Fim: dez(28)}})
	if _, err := a.s.Editar(ctx, a.u, pai.ID, EdicaoTarefa{FimDia: pp(*dez(15))}, true); err != nil {
		t.Fatal(err)
	}
	o, err := a.s.Obter(ctx, a.u, rec.ID)
	if err != nil {
		t.Fatal(err)
	}
	if o.Recorrencia.Inicio != *dez(15) || *o.Recorrencia.Fim != *dez(15) {
		t.Fatalf("regra: %+v", o.Recorrencia)
	}
}

func TestRecorrenteSemFimSobPaiFixo(t *testing.T) {
	a := novoAmbiente(t)
	pe := diaInteiro(dez(1), dez(31), true)
	pe.SetorID = &a.act
	pai := a.criar(t, pe)
	e := EntradaTarefa{Nome: "r", PaiID: &pai.ID, Recorrencia: &Regra{Frequencia: FrequenciaDiaria, Intervalo: 1, Inicio: *dez(5)}}
	var fora ErrForaDoPeriodo
	if _, err := a.s.Criar(context.Background(), a.u, e); !errors.As(err, &fora) {
		t.Fatalf("esperava ErrForaDoPeriodo, veio %v", err)
	}
}

func TestMoverValidaPeriodo(t *testing.T) {
	a := novoAmbiente(t)
	pe := diaInteiro(dez(1), dez(10), true)
	pe.SetorID = &a.act
	pai := a.criar(t, pe)
	se := diaInteiro(dez(20), dez(22), false)
	se.SetorID = &a.act
	solta := a.criar(t, se)
	var fora ErrForaDoPeriodo
	if _, err := a.s.Mover(context.Background(), a.u, solta.ID, &pai.ID, nil); !errors.As(err, &fora) {
		t.Fatalf("esperava ErrForaDoPeriodo, veio %v", err)
	}
}

func TestDerivadoArvoreFunda(t *testing.T) {
	a := novoAmbiente(t)
	raiz := a.criar(t, EntradaTarefa{SetorID: &a.act})
	atual := raiz
	for range 58 {
		atual = a.criar(t, EntradaTarefa{PaiID: &atual.ID})
	}
	folha := diaInteiro(dez(10), dez(12), false)
	folha.PaiID = &atual.ID
	a.criar(t, folha)
	o, err := a.s.Obter(context.Background(), a.u, raiz.ID)
	if err != nil {
		t.Fatal(err)
	}
	conferirPeriodo(t, o.PeriodoEfetivo, dez(10), dez(12))
}

func TestDiaInteiroNoFusoDoUsuario(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	e := diaInteiro(dez(24), dez(24), false)
	e.SetorID = &a.act
	tf := a.criar(t, e)
	o, err := a.s.Obter(ctx, a.u, tf.ID)
	if err != nil {
		t.Fatal(err)
	}
	if *o.InicioDia != *dez(24) || *o.FimDia != *dez(24) {
		t.Fatalf("datas: %v %v", o.InicioDia, o.FimDia)
	}
	conferirPeriodo(t, o.PeriodoEfetivo, dez(24), dez(24))
	if o.PeriodoEfetivo.Inicio.UTC() != time.Date(2026, 12, 24, 3, 0, 0, 0, time.UTC) {
		t.Fatalf("início em UTC: %v", o.PeriodoEfetivo.Inicio.UTC())
	}

	ini := time.Date(2026, 12, 24, 3, 0, 0, 0, time.UTC)
	fim := time.Date(2026, 12, 25, 2, 59, 0, 0, time.UTC)
	pai := a.criar(t, EntradaTarefa{SetorID: &a.act, Inicio: &ini, Fim: &fim, DatasFixas: true})
	f := diaInteiro(dez(24), dez(24), false)
	f.Nome, f.PaiID = "f", &pai.ID
	var fora ErrForaDoPeriodo
	if _, err := a.s.Criar(ctx, a.u, f); !errors.As(err, &fora) {
		t.Fatalf("fim do dia em SP (02:59:59.999Z) passa de 02:59Z: esperava ErrForaDoPeriodo, veio %v", err)
	}
	fim2 := fim.Add(time.Minute)
	if _, err := a.s.Editar(ctx, a.u, pai.ID, EdicaoTarefa{Fim: pp(fim2)}, false); err != nil {
		t.Fatal(err)
	}
	if _, err := a.s.Criar(ctx, a.u, f); err != nil {
		t.Fatalf("dia 24 em SP cabe em [03:00Z, 03:00Z+1d]: %v", err)
	}
}

func TestEditarCamposEIsolamento(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	tf := a.criar(t, EntradaTarefa{SetorID: &a.act, Metas: []Meta{{Texto: "a"}}})
	nome := "novo"
	e, err := a.s.Editar(ctx, a.u, tf.ID, EdicaoTarefa{Nome: &nome, Metas: &[]Meta{{Texto: "x", Feita: true}, {Texto: "y"}}}, false)
	if err != nil {
		t.Fatal(err)
	}
	if e.Nome != "novo" || len(e.Metas) != 2 || e.Metas[0].Texto != "x" || e.Progresso != 50 {
		t.Fatalf("editada: %+v", e)
	}
	vazio := " "
	if _, err := a.s.Editar(ctx, a.u, tf.ID, EdicaoTarefa{Nome: &vazio}, false); !errors.Is(err, ErrValidacao) {
		t.Fatalf("nome vazio: %v", err)
	}
	var outro = a.u
	if err := a.pool.QueryRow(ctx, `INSERT INTO usuarios (nome, email) VALUES ('O', 'o@exemplo.com') RETURNING id`).Scan(&outro); err != nil {
		t.Fatal(err)
	}
	if _, err := a.s.Editar(ctx, outro, tf.ID, EdicaoTarefa{Nome: &nome}, false); !errors.Is(err, ErrNaoEncontrado) {
		t.Fatalf("outro usuário: %v", err)
	}
}

func TestEncolherPaiComHorasAjustaDiaInteiroParaDentro(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	ini := dez(1).InicioEm(saoPaulo)
	fim := dez(31).FimEm(saoPaulo)
	pai := a.criar(t, EntradaTarefa{SetorID: &a.act, Inicio: &ini, Fim: &fim, DatasFixas: true})
	f := diaInteiro(dez(10), dez(25), false)
	f.PaiID = &pai.ID
	filho := a.criar(t, f)

	novoIni := time.Date(2026, 12, 12, 9, 0, 0, 0, saoPaulo)
	novoFim := time.Date(2026, 12, 15, 10, 0, 0, 0, saoPaulo)
	_, err := a.s.Editar(ctx, a.u, pai.ID, EdicaoTarefa{Inicio: pp(novoIni), Fim: pp(novoFim)}, false)
	var conflito ErrConflitoPeriodo
	if !errors.As(err, &conflito) || len(conflito.Afetadas) != 1 {
		t.Fatalf("esperava 1 afetada, veio %v", err)
	}
	ajustado := conflito.Afetadas[0].Ajustado
	if _, err := a.s.Editar(ctx, a.u, pai.ID, EdicaoTarefa{Inicio: pp(novoIni), Fim: pp(novoFim)}, true); err != nil {
		t.Fatal(err)
	}
	o, err := a.s.Obter(ctx, a.u, filho.ID)
	if err != nil {
		t.Fatal(err)
	}
	if *o.InicioDia != *dez(13) || *o.FimDia != *dez(14) {
		t.Fatalf("filho: %v–%v", o.InicioDia, o.FimDia)
	}
	lim := Periodo{Inicio: &novoIni, Fim: &novoFim}
	if err := ValidarDentro(o.PeriodoEfetivo, lim); err != nil {
		t.Fatalf("filho gravado fora do pai: %+v", o.PeriodoEfetivo)
	}
	if !o.PeriodoEfetivo.Inicio.Equal(*ajustado.Inicio) || !o.PeriodoEfetivo.Fim.Equal(*ajustado.Fim) {
		t.Fatalf("ajustado %+v difere do gravado %+v", ajustado, o.PeriodoEfetivo)
	}
}

func TestEncolherSemDiaInteiroDentroFalha(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	ini := dez(1).InicioEm(saoPaulo)
	fim := dez(31).FimEm(saoPaulo)
	pai := a.criar(t, EntradaTarefa{SetorID: &a.act, Inicio: &ini, Fim: &fim, DatasFixas: true})
	f := diaInteiro(dez(10), dez(25), false)
	f.PaiID = &pai.ID
	filho := a.criar(t, f)
	novoIni := time.Date(2026, 12, 15, 9, 0, 0, 0, saoPaulo)
	novoFim := time.Date(2026, 12, 15, 18, 0, 0, 0, saoPaulo)
	var fora ErrForaDoPeriodo
	if _, err := a.s.Editar(ctx, a.u, pai.ID, EdicaoTarefa{Inicio: pp(novoIni), Fim: pp(novoFim)}, true); !errors.As(err, &fora) {
		t.Fatalf("esperava ErrForaDoPeriodo, veio %v", err)
	}
	o, err := a.s.Obter(ctx, a.u, filho.ID)
	if err != nil {
		t.Fatal(err)
	}
	if *o.InicioDia != *dez(10) || *o.FimDia != *dez(25) {
		t.Fatalf("filho alterado: %v–%v", o.InicioDia, o.FimDia)
	}
}
