package http

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/turos22/Dion/servidor/internal/datas"
)

func hojeSP() string {
	loc, _ := time.LoadLocation("America/Sao_Paulo")
	return datas.DeInstante(time.Now(), loc).String()
}

func TestRotinasCiclo(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	st, r := c.chamar("POST", "/rotinas", a, map[string]any{"nome": "Beba água", "icone": "cup-water", "frase": "Um copo",
		"dias_semana": []int{0, 1, 2, 3, 4, 5, 6}, "horarios": []string{"08:00"}})
	if st != 201 || r["ativa"] != true || r["sequencia"].(float64) != 0 || r["prevista_hoje"] != true {
		t.Fatalf("criar: %d %v", st, r)
	}
	id := r["id"].(string)
	hoje := hojeSP()
	for i := 0; i < 2; i++ {
		if st, b := c.chamarCru("PUT", "/rotinas/"+id+"/marcas/"+hoje, a, "", nil); st != 204 {
			t.Fatalf("marcar: %d %s", st, b)
		}
	}
	l := c.lista("GET", "/rotinas", a)
	if len(l) != 1 || l[0]["feita_hoje"] != true || l[0]["sequencia"].(float64) != 1 {
		t.Fatalf("lista: %v", l)
	}
	st, r = c.chamar("PATCH", "/rotinas/"+id, a, map[string]any{"ativa": false, "cor": "#2563EB"})
	if st != 200 || r["ativa"] != false || r["cor"] != "#2563EB" || r["nome"] != "Beba água" || r["frase"] != "Um copo" {
		t.Fatalf("editar: %d %v", st, r)
	}
	st, r = c.chamar("PATCH", "/rotinas/"+id, a, map[string]any{"cor": nil})
	if st != 200 || r["cor"] != nil || r["ativa"] != false {
		t.Fatalf("cor null: %d %v", st, r)
	}
	if st, _ := c.chamarCru("DELETE", "/rotinas/"+id+"/marcas/"+hoje, a, "", nil); st != 204 {
		t.Fatalf("desmarcar: %d", st)
	}
	if l := c.lista("GET", "/rotinas", a); l[0]["feita_hoje"] != false {
		t.Fatalf("depois de desmarcar: %v", l)
	}
	if st, _ := c.chamarCru("DELETE", "/rotinas/"+id, a, "", nil); st != 204 {
		t.Fatalf("excluir: %d", st)
	}
	if l := c.lista("GET", "/rotinas", a); len(l) != 0 {
		t.Fatalf("depois de excluir: %v", l)
	}
}

func TestRotinasErros(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	if st, m := c.chamar("POST", "/rotinas", a, map[string]any{"nome": "X", "icone": "x", "dias_semana": []int{}}); st != 400 || m["codigo"] != "validacao" {
		t.Fatalf("sem dias: %d %v", st, m)
	}
	_, r := c.chamar("POST", "/rotinas", a, map[string]any{"nome": "X", "icone": "x", "dias_semana": []int{1}})
	id := r["id"].(string)
	if st, _ := c.chamarCru("PUT", "/rotinas/"+id+"/marcas/2026-13-40", a, "", nil); st != 400 {
		t.Fatalf("data inválida: %d", st)
	}
	b := c.entrarComo("bia@exemplo.com")
	if st, _ := c.chamarCru("PUT", "/rotinas/"+id+"/marcas/2026-12-26", b, "", nil); st != 404 {
		t.Fatalf("marcar de outro: %d", st)
	}
	if st, _ := c.chamar("PATCH", "/rotinas/"+id, b, map[string]any{"nome": "Y"}); st != 404 {
		t.Fatalf("editar de outro: %d", st)
	}
	if st, _ := c.chamarCru("DELETE", "/rotinas/"+id, b, "", nil); st != 404 {
		t.Fatalf("excluir de outro: %d", st)
	}
}

func TestRotinasMarcaIdempotente(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	_, r := c.chamar("POST", "/rotinas", a, map[string]any{"nome": "X", "icone": "x", "dias_semana": []int{0, 1, 2, 3, 4, 5, 6}})
	id := r["id"].(string)
	hoje := hojeSP()
	if st, _ := c.chamarCru("PUT", "/rotinas/"+id+"/marcas/"+hoje, a, "chave-1", nil); st != 204 {
		t.Fatal(st)
	}
	c.chamarCru("DELETE", "/rotinas/"+id+"/marcas/"+hoje, a, "chave-2", nil)
	// Reenvio da primeira chave não remarca.
	if st, _ := c.chamarCru("PUT", "/rotinas/"+id+"/marcas/"+hoje, a, "chave-1", nil); st != 204 {
		t.Fatal(st)
	}
	l := c.lista("GET", "/rotinas", a)
	if l[0]["feita_hoje"] != false {
		x, _ := json.Marshal(l)
		t.Fatalf("reenvio executou de novo: %s", x)
	}
}
