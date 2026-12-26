package http

import (
	nethttp "net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/calendario"
	"github.com/turos22/Dion/servidor/internal/rotinas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
)

func TestCutucaoAposEscritaDeTarefa(t *testing.T) {
	c := novoCenario(t)
	c.srv.Close()
	var mu sync.Mutex
	var cutucados []uuid.UUID
	cad := cadastros.NovoRepositorio(c.pool)
	tar := tarefas.NovoServico(c.pool, cad, time.Now)
	c.srv = httptest.NewServer(Montar(Dependencias{Contas: c.s, Pool: c.pool, Cadastros: cad, Tarefas: tar,
		Calendario: calendario.NovaConsulta(c.pool, tar, time.Now), Rotinas: rotinas.NovoRepositorio(c.pool),
		Cutucar: func(u uuid.UUID) { mu.Lock(); cutucados = append(cutucados, u); mu.Unlock() }}))
	t.Cleanup(c.srv.Close)
	a := c.entrarComConta()
	setor := c.criarSetor(a, "ACT")
	contar := func() int { mu.Lock(); defer mu.Unlock(); return len(cutucados) }
	if contar() != 0 {
		t.Fatal("criar setor não deveria cutucar")
	}
	tf := c.criarTarefa(a, map[string]any{"setor_id": setor, "nome": "A"})
	if contar() != 1 || cutucados[0] == uuid.Nil {
		t.Fatalf("POST 201 deveria cutucar: %v", cutucados)
	}
	if st, _ := c.chamar("GET", "/tarefas/"+tf["id"].(string), a, nil); st != nethttp.StatusOK || contar() != 1 {
		t.Fatalf("GET não deveria cutucar: %d", contar())
	}
	if st, _ := c.chamar("POST", "/tarefas", a, map[string]any{"setor_id": setor, "nome": ""}); st != 400 || contar() != 1 {
		t.Fatalf("4xx não deveria cutucar: %d %d", st, contar())
	}
	if st, _ := c.chamar("PATCH", "/tarefas/"+tf["id"].(string), a, map[string]any{"nome": "B"}); st != 200 || contar() != 2 {
		t.Fatalf("PATCH 200 deveria cutucar: %d %d", st, contar())
	}
}
