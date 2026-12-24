package http

import (
	"strings"
	"encoding/json"
	"testing"
	"time"
)

func (c *cenario) criarSetor(acesso, prefixo string) string {
	c.t.Helper()
	st, m := c.chamar("POST", "/setores", acesso, map[string]any{"nome": "Setor " + prefixo, "prefixo": prefixo})
	if st != 201 {
		c.t.Fatalf("criar setor: %d %v", st, m)
	}
	return m["id"].(string)
}

func (c *cenario) criarTarefa(acesso string, corpo map[string]any) map[string]any {
	c.t.Helper()
	st, m := c.chamar("POST", "/tarefas", acesso, corpo)
	if st != 201 {
		c.t.Fatalf("criar tarefa: %d %v", st, m)
	}
	return m
}

func (c *cenario) lista(metodo, caminho, acesso string) []map[string]any {
	c.t.Helper()
	st, b := c.chamarCru(metodo, caminho, acesso, "", nil)
	if st != 200 {
		c.t.Fatalf("%s %s: %d %s", metodo, caminho, st, b)
	}
	var l []map[string]any
	if err := json.Unmarshal(b, &l); err != nil || l == nil {
		c.t.Fatalf("lista inválida: %s", b)
	}
	return l
}

func TestCriarTarefaEObter(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	tar := c.criarTarefa(a, map[string]any{"setor_id": setor, "nome": "Relatório"})
	if tar["codigo"] != "ACT-1" {
		t.Fatalf("código: %v", tar["codigo"])
	}
	st, obtida := c.chamar("GET", "/tarefas/"+tar["id"].(string), a, nil)
	if st != 200 {
		t.Fatalf("obter: %d %v", st, obtida)
	}
	x, _ := json.Marshal(tar)
	y, _ := json.Marshal(obtida)
	if string(x) != string(y) {
		t.Fatalf("diferem:\n%s\n%s", x, y)
	}
	for _, campo := range []string{"metas", "janelas", "categoria_ids"} {
		if _, ok := obtida[campo].([]any); !ok {
			t.Fatalf("%s não é array: %v", campo, obtida[campo])
		}
	}
}

func TestNomeVazio400(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	st, m := c.chamar("POST", "/tarefas", a, map[string]any{"setor_id": setor, "nome": "  "})
	if st != 400 || m["codigo"] != "validacao" {
		t.Fatalf("veio %d %v", st, m)
	}
	st, m = c.chamar("POST", "/setores", a, map[string]any{"nome": "", "prefixo": "XY"})
	if st != 400 || m["codigo"] != "validacao" {
		t.Fatalf("setor: %d %v", st, m)
	}
}

func TestEditarSetorParcial(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	st, m := c.chamar("POST", "/setores", a, map[string]any{"nome": "A", "prefixo": "ACT", "cor": "#f00"})
	if st != 201 {
		t.Fatalf("%d %v", st, m)
	}
	id := m["id"].(string)
	st, m = c.chamar("PATCH", "/setores/"+id, a, map[string]any{"nome": "B"})
	if st != 200 || m["nome"] != "B" || m["prefixo"] != "ACT" || m["cor"] != "#f00" {
		t.Fatalf("parcial: %d %v", st, m)
	}
	st, m = c.chamar("PATCH", "/setores/"+id, a, map[string]any{"cor": nil})
	if st != 200 || m["cor"] != nil || m["nome"] != "B" {
		t.Fatalf("limpar cor: %d %v", st, m)
	}
	st, m = c.chamar("POST", "/categorias", a, map[string]any{"nome": "Reunião", "cor": "#0f0"})
	if st != 201 {
		t.Fatalf("%d %v", st, m)
	}
	cat := m["id"].(string)
	st, m = c.chamar("PATCH", "/categorias/"+cat, a, map[string]any{"nome": "Call"})
	if st != 200 || m["cor"] != "#0f0" {
		t.Fatalf("categoria parcial: %d %v", st, m)
	}
	if l := c.lista("GET", "/origens", a); len(l) != 0 {
		t.Fatalf("origens: %v", l)
	}
}

func TestConflitoPeriodoHTTP(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	pai := c.criarTarefa(a, map[string]any{"setor_id": setor, "nome": "Pai", "dia_inteiro": true,
		"inicio_dia": "2026-12-01", "fim_dia": "2026-12-31", "datas_fixas": true})
	c.criarTarefa(a, map[string]any{"pai_id": pai["id"], "nome": "Filho", "dia_inteiro": true,
		"inicio_dia": "2026-12-20", "fim_dia": "2026-12-25"})
	caminho := "/tarefas/" + pai["id"].(string)
	st, m := c.chamar("PATCH", caminho, a, map[string]any{"fim_dia": "2026-12-15"})
	if st != 409 || m["codigo"] != "conflito_periodo" {
		t.Fatalf("veio %d %v", st, m)
	}
	af := m["detalhes"].(map[string]any)["afetadas"].([]any)
	if _, ok := af[0].(map[string]any)["ajustado"].(map[string]any); !ok {
		t.Fatalf("afetadas: %v", af)
	}
	st, m = c.chamar("PATCH", caminho+"?confirmar=true", a, map[string]any{"fim_dia": "2026-12-15"})
	if st != 200 {
		t.Fatalf("confirmado: %d %v", st, m)
	}
}

func TestHojeHTTP(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	sp, _ := time.LoadLocation("America/Sao_Paulo")
	hoje := time.Now().In(sp).Format("2006-01-02")
	tar := c.criarTarefa(a, map[string]any{"setor_id": setor, "nome": "Hoje", "dia_inteiro": true,
		"inicio_dia": hoje, "fim_dia": hoje})
	st, m := c.chamar("GET", "/hoje", a, nil)
	if st != 200 {
		t.Fatalf("%d %v", st, m)
	}
	dia := m["do_dia"].([]any)
	if len(dia) != 1 || dia[0].(map[string]any)["tarefa_id"] != tar["id"] {
		t.Fatalf("do_dia: %v", m)
	}
	if _, ok := m["atrasadas"].([]any); !ok {
		t.Fatalf("atrasadas: %v", m)
	}
}

func TestOcorrenciaHTTP(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	tar := c.criarTarefa(a, map[string]any{"setor_id": setor, "nome": "Diária", "dia_inteiro": true,
		"recorrencia": map[string]any{"frequencia": "diaria", "intervalo": 1, "inicio": "2026-12-01"}})
	st, b := c.chamarCru("PUT", "/tarefas/"+tar["id"].(string)+"/ocorrencias/2026-12-07", a, "", map[string]any{"estado": "feita"})
	if st != 204 {
		t.Fatalf("marcar: %d %s", st, b)
	}
	itens := c.lista("GET", "/calendario/dia/2026-12-07", a)
	if len(itens) != 1 || itens[0]["ocorrencia"] != "feita" {
		t.Fatalf("dia: %v", itens)
	}
}

func TestIsolamentoUsuarios(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	tar := c.criarTarefa(a, map[string]any{"setor_id": setor, "nome": "Minha"})
	b := c.entrarComo("bia@exemplo.com")
	st, m := c.chamar("GET", "/tarefas/"+tar["id"].(string), b, nil)
	if st != 404 || m["codigo"] != "nao_encontrado" {
		t.Fatalf("veio %d %v", st, m)
	}
}

func TestHojeAtrasadaTemFim(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	c.criarTarefa(a, map[string]any{"setor_id": setor, "nome": "Velha", "dia_inteiro": true,
		"inicio_dia": "2020-01-01", "fim_dia": "2020-01-02"})
	st, m := c.chamar("GET", "/hoje", a, nil)
	if st != 200 {
		t.Fatalf("%d %v", st, m)
	}
	atr := m["atrasadas"].([]any)
	if len(atr) != 1 {
		t.Fatalf("atrasadas: %v", m)
	}
	fim, ok := atr[0].(map[string]any)["fim"].(string)
	if !ok || !strings.HasPrefix(fim, "2020-01-0") {
		t.Fatalf("fim: %v", atr[0])
	}
}
