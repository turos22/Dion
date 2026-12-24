package http

import (
	"encoding/json"
	"reflect"
	"strings"
	"sync"
	"testing"
)

func TestIdempotenciaRepete(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	corpo := map[string]any{"setor_id": setor, "nome": "Uma vez"}
	st1, b1 := c.chamarCru("POST", "/tarefas", a, "chave-1", corpo)
	st2, b2 := c.chamarCru("POST", "/tarefas", a, "chave-1", corpo)
	var m1, m2 any
	_ = json.Unmarshal(b1, &m1)
	_ = json.Unmarshal(b2, &m2)
	if st1 != 201 || st2 != 201 || !reflect.DeepEqual(m1, m2) {
		t.Fatalf("respostas: %d %s / %d %s", st1, b1, st2, b2)
	}
	if l := c.lista("GET", "/setores/"+setor+"/arvore", a); len(l) != 1 {
		t.Fatalf("árvore: %v", l)
	}
}

func TestIdempotenciaDivergente(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	c.chamarCru("POST", "/tarefas", a, "chave-1", map[string]any{"setor_id": setor, "nome": "A"})
	st, b := c.chamarCru("POST", "/tarefas", a, "chave-1", map[string]any{"setor_id": setor, "nome": "B"})
	var m map[string]any
	_ = json.Unmarshal(b, &m)
	if st != 422 || m["codigo"] != "idempotencia_divergente" {
		t.Fatalf("veio %d %s", st, b)
	}
}

func TestIdempotenciaChaveLonga(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	st, b := c.chamarCru("POST", "/tarefas", a, strings.Repeat("x", 101), map[string]any{"setor_id": setor, "nome": "A"})
	if st != 400 || !strings.Contains(string(b), `"validacao"`) {
		t.Fatalf("veio %d %s", st, b)
	}
}

func TestIdempotenciaPorUsuario(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	b := c.entrarComo("bia@exemplo.com")
	sa, sb := c.criarSetor(a, "ACT"), c.criarSetor(b, "BIA")
	if st, r := c.chamarCru("POST", "/tarefas", a, "k", map[string]any{"setor_id": sa, "nome": "A"}); st != 201 {
		t.Fatalf("%d %s", st, r)
	}
	if st, r := c.chamarCru("POST", "/tarefas", b, "k", map[string]any{"setor_id": sb, "nome": "B"}); st != 201 {
		t.Fatalf("outro usuário: %d %s", st, r)
	}
}

func TestIdempotenciaConcorrente(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	corpo := map[string]any{"setor_id": setor, "nome": "Corrida"}
	var wg sync.WaitGroup
	for range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			c.chamarCru("POST", "/tarefas", a, "mesma", corpo)
		}()
	}
	wg.Wait()
	if l := c.lista("GET", "/setores/"+setor+"/arvore", a); len(l) != 1 {
		t.Fatalf("árvore com %d tarefas", len(l))
	}
}
