package http

import (
	"encoding/json"
	nethttp "net/http"
	"strings"
	"testing"
	"time"

	"github.com/turos22/Dion/servidor/internal/calendario"
	"github.com/turos22/Dion/servidor/internal/ia"
	"github.com/turos22/Dion/servidor/internal/limite"
	"github.com/turos22/Dion/servidor/internal/mcp"
)

func TestTokensAPI(t *testing.T) {
	c := novoCenarioCom(t, nil)
	a := c.entrarComConta()
	if st, _ := c.chamar("POST", "/tokens", a, map[string]any{"nome": ""}); st != 400 {
		t.Fatalf("nome vazio: %d", st)
	}
	st, criado := c.chamar("POST", "/tokens", a, map[string]any{"nome": "James"})
	segredo, _ := criado["segredo"].(string)
	if st != 201 || !strings.HasPrefix(segredo, "dion_pat_") || criado["token"].(map[string]any)["nome"] != "James" {
		t.Fatalf("criar: %d %v", st, criado)
	}
	id := criado["token"].(map[string]any)["id"].(string)
	st, b := c.chamarCru("GET", "/tokens", a, "", nil)
	var l []map[string]any
	_ = json.Unmarshal(b, &l)
	if st != 200 || len(l) != 1 || l[0]["ultimo_uso_em"] != nil || strings.Contains(string(b), segredo) {
		t.Fatalf("listar: %d %s", st, b)
	}
	// O token pessoal não serve para a API REST.
	if st, _ := c.chamar("GET", "/tokens", segredo, nil); st != 401 {
		t.Fatalf("token pessoal na API: %d", st)
	}
	if st, _ := c.chamarCru("DELETE", "/tokens/"+id, a, "", nil); st != 204 {
		t.Fatalf("revogar: %d", st)
	}
	if st, _ := c.chamarCru("DELETE", "/tokens/"+id, a, "", nil); st != 404 {
		t.Fatalf("revogar de novo: %d", st)
	}
}

func TestMCPMontadoForaDaAPIEDaSPA(t *testing.T) {
	c := novoCenarioCom(t, func(d *Dependencias) {
		d.WebDir = t.TempDir()
		ferr := ia.NovasFerramentas(d.Pool, d.Cadastros, d.Calendario, d.Rotinas, ia.NovoRepositorio(d.Pool))
		d.MCP = mcp.Handler(mcp.Dependencias{Pool: d.Pool, Tokens: d.Tokens, Ferramentas: ferr, Tarefas: d.Tarefas,
			Cadastros: d.Cadastros, Limite: limite.Novo(60, time.Minute, time.Now)})
	})
	a := c.entrarComConta()
	_, criado := c.chamar("POST", "/tokens", a, map[string]any{"nome": "James"})
	for _, caso := range []struct {
		token string
		st    int
	}{{"", 401}, {a, 401}, {criado["segredo"].(string), 200}} {
		req, _ := nethttp.NewRequest("POST", c.srv.URL+"/mcp", strings.NewReader(`{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25"}}`))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Accept", "application/json, text/event-stream")
		if caso.token != "" {
			req.Header.Set("Authorization", "Bearer "+caso.token)
		}
		resp, err := nethttp.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != caso.st {
			t.Fatalf("token %.12q: %d, esperava %d", caso.token, resp.StatusCode, caso.st)
		}
	}
}

func TestRecomendacoesAPI(t *testing.T) {
	semIA := novoCenarioCom(t, nil)
	a := semIA.entrarComConta()
	if st, b := semIA.chamarCru("GET", "/recomendacoes/hoje", a, "", nil); st != 200 || strings.TrimSpace(string(b)) != "[]" {
		t.Fatalf("sem IA: %d %s", st, b)
	}
	f := &ia.Falso{Roteiro: []ia.Resposta{{Texto: `{"recomendacoes":[{"titulo":"Revisar Cálculo","motivo":"prova na sexta","codigo":null}]}`, Parada: ia.ParadaFim}}}
	c := novoCenarioCom(t, func(d *Dependencias) {
		repo := ia.NovoRepositorio(d.Pool)
		ferr := ia.NovasFerramentas(d.Pool, d.Cadastros, calendario.NovaConsulta(d.Pool, d.Tarefas, time.Now), d.Rotinas, repo)
		d.Recomendador = ia.NovoRecomendador(d.Pool, repo, f, ferr, 10, time.Now)
	})
	b := c.entrarComConta()
	st, corpo := c.chamarCru("GET", "/recomendacoes/hoje", b, "", nil)
	var l []map[string]any
	_ = json.Unmarshal(corpo, &l)
	if st != 200 || len(l) != 1 || l[0]["titulo"] != "Revisar Cálculo" || l[0]["tarefa_id"] != nil {
		t.Fatalf("hoje: %d %s", st, corpo)
	}
	if st, _ := c.chamarCru("POST", "/recomendacoes/"+l[0]["id"].(string)+"/dispensar", b, "", nil); st != 204 {
		t.Fatalf("dispensar: %d", st)
	}
	if st, corpo := c.chamarCru("GET", "/recomendacoes/hoje", b, "", nil); st != 200 || strings.TrimSpace(string(corpo)) != "[]" {
		t.Fatalf("depois de dispensar: %d %s", st, corpo)
	}
}
