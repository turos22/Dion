package http

import (
	"context"
	nethttp "net/http"
	"net/http/httptest"

	"encoding/json"
	"github.com/google/uuid"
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
	sts := make([]int, 8)
	corpos := make([][]byte, 8)
	for i := range 8 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			sts[i], corpos[i] = c.chamarCru("POST", "/tarefas", a, "mesma", corpo)
		}()
	}
	wg.Wait()
	var primeiro any
	for i, st := range sts {
		if st != 201 && st != 409 {
			t.Fatalf("status %d: %s", st, corpos[i])
		}
		if st == 201 {
			var m any
			_ = json.Unmarshal(corpos[i], &m)
			if primeiro == nil {
				primeiro = m
			} else if !reflect.DeepEqual(primeiro, m) {
				t.Fatalf("corpos 201 diferem")
			}
		}
	}
	if l := c.lista("GET", "/setores/"+setor+"/arvore", a); len(l) != 1 {
		t.Fatalf("árvore com %d tarefas", len(l))
	}
}

func TestIdempotenciaChaveEmBranco(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	st, b := c.chamarCru("POST", "/tarefas", a, "   ", map[string]any{"setor_id": setor, "nome": "A"})
	if st != 400 || !strings.Contains(string(b), `"validacao"`) {
		t.Fatalf("veio %d %s", st, b)
	}
}

func TestIdempotenciaReservaAbandonada(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	_, err := c.pool.Exec(context.Background(), `INSERT INTO idempotencia (usuario_id, chave, hash_corpo, criada_em)
		SELECT id, 'velha', '\x00', now() - interval '10 minutes' FROM usuarios WHERE email = 'ana@exemplo.com'`)
	if err != nil {
		t.Fatal(err)
	}
	st, b := c.chamarCru("POST", "/tarefas", a, "velha", map[string]any{"setor_id": setor, "nome": "A"})
	if st != 201 {
		t.Fatalf("veio %d %s", st, b)
	}
}

func TestIdempotenciaPanicoLiberaReserva(t *testing.T) {
	c := novoCenario(t)
	c.entrarComConta()
	var u uuid.UUID
	if err := c.pool.QueryRow(context.Background(), `SELECT id FROM usuarios`).Scan(&u); err != nil {
		t.Fatal(err)
	}
	h := idempotencia(c.pool, nethttp.HandlerFunc(func(nethttp.ResponseWriter, *nethttp.Request) { panic("falha") }))
	req := httptest.NewRequest("POST", "/api/v1/tarefas", strings.NewReader(`{}`))
	req.Header.Set("Idempotency-Key", "k")
	req = req.WithContext(context.WithValue(req.Context(), chaveUsuario{}, u))
	func() {
		defer func() { _ = recover() }()
		h.ServeHTTP(httptest.NewRecorder(), req)
	}()
	var n int
	if err := c.pool.QueryRow(context.Background(), `SELECT count(*) FROM idempotencia`).Scan(&n); err != nil || n != 0 {
		t.Fatalf("reservas: %d %v", n, err)
	}
}
