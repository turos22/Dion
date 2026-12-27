package http

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/calendario"
	"github.com/turos22/Dion/servidor/internal/ia"
)

func cenarioIA(t *testing.T, f *ia.Falso) *cenario {
	return novoCenarioCom(t, func(d *Dependencias) {
		repo := ia.NovoRepositorio(d.Pool)
		ferr := ia.NovasFerramentas(d.Pool, d.Cadastros, calendario.NovaConsulta(d.Pool, d.Tarefas, time.Now), d.Rotinas, repo)
		d.Chat = ia.NovoChat(d.Pool, repo, f, ferr, 10, time.Now)
		d.Sugestor = ia.NovoSugestor(d.Pool, repo, f, d.Tarefas, 10, time.Now)
	})
}

type eventoSSE struct {
	nome  string
	dados map[string]any
}

func lerSSE(t *testing.T, corpo string) []eventoSSE {
	t.Helper()
	var evs []eventoSSE
	for _, bloco := range strings.Split(strings.TrimSpace(corpo), "\n\n") {
		var e eventoSSE
		for _, linha := range strings.Split(bloco, "\n") {
			if v, ok := strings.CutPrefix(linha, "event: "); ok {
				e.nome = v
			} else if v, ok := strings.CutPrefix(linha, "data: "); ok {
				if err := json.Unmarshal([]byte(v), &e.dados); err != nil {
					t.Fatalf("data não é JSON: %q", v)
				}
			}
		}
		evs = append(evs, e)
	}
	return evs
}

func TestChatSSE(t *testing.T) {
	f := &ia.Falso{Roteiro: []ia.Resposta{
		{Conteudo: json.RawMessage(`{"role":"assistant","content":[{"type":"text","text":"Vou propor."},{"type":"tool_use","id":"toolu_1","name":"propor_tarefa","input":{}}]}`),
			Texto: "Vou propor.", Parada: ia.ParadaFerramenta,
			Chamadas: []ia.Chamada{{ID: "toolu_1", Nome: "propor_tarefa", Entrada: json.RawMessage(`{"nome":"Comprar pão","area":"Casa","data":"2026-12-30","hora":null,"prioridade":"alta","descricao":null}`)}}},
		{Conteudo: json.RawMessage(`{"role":"assistant","content":[{"type":"text","text":"Pronto, olhe o cartão."}]}`), Texto: "Pronto, olhe o cartão.", Parada: ia.ParadaFim},
	}, Trechos: [][]string{{"Vou ", "propor."}, {"Pronto, olhe o cartão."}}}
	c := cenarioIA(t, f)
	a := c.entrarComConta()
	if st, _ := c.chamar("POST", "/setores", a, map[string]any{"nome": "Casa", "prefixo": "CA"}); st != 201 {
		t.Fatalf("setor: %d", st)
	}
	st, conv := c.chamar("POST", "/chat/conversas", a, nil)
	if st != 201 || conv["titulo"] != "" {
		t.Fatalf("criar conversa: %d %v", st, conv)
	}
	id := conv["id"].(string)
	st, b := c.chamarCru("POST", "/chat/conversas/"+id+"/mensagens", a, "", map[string]any{"texto": "lembre do pão"})
	if st != 200 {
		t.Fatalf("mensagem: %d %s", st, b)
	}
	evs := lerSSE(t, string(b))
	var nomes []string
	for _, e := range evs {
		nomes = append(nomes, e.nome)
	}
	if strings.Join(nomes, ",") != "texto,texto,proposta,texto,fim" || evs[2].dados["nome"] != "Comprar pão" || evs[2].dados["estado"] != "pendente" {
		t.Fatalf("eventos: %v", evs)
	}
	st, det := c.chamar("GET", "/chat/conversas/"+id, a, nil)
	ms := det["mensagens"].([]any)
	if st != 200 || len(ms) != 3 || ms[0].(map[string]any)["texto"] != "lembre do pão" || len(det["propostas"].([]any)) != 1 {
		t.Fatalf("detalhe: %d %v", st, det)
	}
	if l := c.lista("GET", "/chat/conversas", a); len(l) != 1 || l[0]["titulo"] != "lembre do pão" {
		t.Fatalf("lista: %v", l)
	}
	bia := c.entrarComo("bia@exemplo.com")
	if st, _ := c.chamar("GET", "/chat/conversas/"+id, bia, nil); st != 404 {
		t.Fatalf("outro usuário: %d", st)
	}
	if st, _ := c.chamarCru("POST", "/chat/conversas/"+id+"/mensagens", bia, "", map[string]any{"texto": "oi"}); st != 404 {
		t.Fatalf("outro usuário enviou: %d", st)
	}
	if st, m := c.chamar("POST", "/chat/conversas/"+id+"/mensagens", a, map[string]any{"texto": " "}); st != 400 || m["codigo"] != "validacao" {
		t.Fatalf("vazio: %d %v", st, m)
	}
	if _, err := c.pool.Exec(t.Context(), `INSERT INTO ia_uso (operacao, modelo, custo_usd) VALUES ('chat', 'x', 50)`); err != nil {
		t.Fatal(err)
	}
	if st, m := c.chamar("POST", "/chat/conversas/"+id+"/mensagens", a, map[string]any{"texto": "mais"}); st != 429 || m["codigo"] != "teto_ia" {
		t.Fatalf("teto: %d %v", st, m)
	}
}

func TestChatSemIA503(t *testing.T) {
	c := novoCenario(t)
	a := c.entrarComConta()
	for _, k := range [][2]string{{"GET", "/chat/conversas"}, {"POST", "/chat/conversas"}} {
		if st, m := c.chamar(k[0], k[1], a, nil); st != 503 || m["codigo"] != "ia_nao_configurada" {
			t.Fatalf("%v: %d %v", k, st, m)
		}
	}
	if st, m := c.chamar("POST", "/chat/conversas/00000000-0000-0000-0000-000000000001/mensagens", a, map[string]any{"texto": "oi"}); st != 503 || m["codigo"] != "ia_nao_configurada" {
		t.Fatalf("mensagem: %d %v", st, m)
	}
}

func TestPropostasConfirmarDescartar(t *testing.T) {
	c := cenarioIA(t, &ia.Falso{})
	a := c.entrarComConta()
	_, eu := c.chamar("GET", "/eu", a, nil)
	u := uuid.MustParse(eu["id"].(string))
	_, setor := c.chamar("POST", "/setores", a, map[string]any{"nome": "Casa", "prefixo": "CA"})
	sid := uuid.MustParse(setor["id"].(string))
	repo := ia.NovoRepositorio(c.pool)
	conv, _ := repo.CriarConversa(t.Context(), u)
	p1, _ := repo.CriarProposta(t.Context(), u, conv.ID, ia.DadosProposta{Nome: "Comprar pão", SetorID: sid, SetorNome: "Casa", Data: "2026-12-30", Hora: "08:30", Prioridade: "alta"})
	p2, _ := repo.CriarProposta(t.Context(), u, conv.ID, ia.DadosProposta{Nome: "Ler", SetorID: sid, SetorNome: "Casa", Data: "2026-12-31"})
	p3, _ := repo.CriarProposta(t.Context(), u, conv.ID, ia.DadosProposta{Nome: "Descartável", SetorID: sid, SetorNome: "Casa"})

	bia := c.entrarComo("bia@exemplo.com")
	if st, _ := c.chamar("POST", "/chat/propostas/"+p1.ID.String()+"/confirmar", bia, nil); st != 404 {
		t.Fatalf("outro usuário confirmou: %d", st)
	}
	st, r := c.chamar("POST", "/chat/propostas/"+p1.ID.String()+"/confirmar", a, nil)
	if st != 200 || r["estado"] != "criada" || r["tarefa_id"] == nil {
		t.Fatalf("confirmar: %d %v", st, r)
	}
	st, tar := c.chamar("GET", "/tarefas/"+r["tarefa_id"].(string), a, nil)
	if st != 200 || tar["nome"] != "Comprar pão" || tar["prioridade"] != "alta" || tar["dia_inteiro"] != false || !instanteIgual(tar["inicio"].(string), "2026-12-30T08:30:00-03:00") {
		t.Fatalf("tarefa: %d %v", st, tar)
	}
	if st, m := c.chamar("POST", "/chat/propostas/"+p1.ID.String()+"/confirmar", a, nil); st != 409 || m["codigo"] != "proposta_resolvida" {
		t.Fatalf("confirmar duas vezes: %d %v", st, m)
	}
	_, r = c.chamar("POST", "/chat/propostas/"+p2.ID.String()+"/confirmar", a, nil)
	if _, tar := c.chamar("GET", "/tarefas/"+r["tarefa_id"].(string), a, nil); tar["dia_inteiro"] != true || tar["inicio_dia"] != "2026-12-31" {
		t.Fatalf("dia inteiro: %v", tar)
	}
	if st, r := c.chamar("POST", "/chat/propostas/"+p3.ID.String()+"/descartar", a, nil); st != 200 || r["estado"] != "descartada" {
		t.Fatalf("descartar: %d %v", st, r)
	}
	if st, _ := c.chamar("POST", "/chat/propostas/"+p3.ID.String()+"/confirmar", a, nil); st != 409 {
		t.Fatalf("confirmar descartada: %d", st)
	}
	var n int
	_ = c.pool.QueryRow(t.Context(), `SELECT count(*) FROM tarefas`).Scan(&n)
	if n != 2 {
		t.Fatalf("tarefas criadas: %d", n)
	}
}

func TestSugerirReflexaoHTTP(t *testing.T) {
	f := &ia.Falso{Roteiro: []ia.Resposta{{Texto: `{"motivo":"m","como":"c","porque":"p"}`, Parada: ia.ParadaFim}}}
	c := cenarioIA(t, f)
	a := c.entrarComConta()
	if _, m := c.chamar("GET", "/ia", a, nil); m["disponivel"] != true {
		t.Fatalf("situação: %v", m)
	}
	_, setor := c.chamar("POST", "/setores", a, map[string]any{"nome": "Casa", "prefixo": "CA"})
	_, tar := c.chamar("POST", "/tarefas", a, map[string]any{"setor_id": setor["id"], "nome": "Correr"})
	id := tar["id"].(string)
	bia := c.entrarComo("bia@exemplo.com")
	if st, _ := c.chamar("POST", "/tarefas/"+id+"/sugerir-reflexao", bia, nil); st != 404 {
		t.Fatalf("outro usuário: %d", st)
	}
	st, r := c.chamar("POST", "/tarefas/"+id+"/sugerir-reflexao", a, nil)
	if st != 200 || r["motivo"] != "m" || r["como"] != "c" || r["porque"] != "p" {
		t.Fatalf("sugerir: %d %v", st, r)
	}
	f.Roteiro = []ia.Resposta{{Parada: ia.ParadaRecusa}}
	if st, m := c.chamar("POST", "/tarefas/"+id+"/sugerir-reflexao", a, nil); st != 422 || m["codigo"] != "recusa_ia" {
		t.Fatalf("recusa: %d %v", st, m)
	}
	s := novoCenario(t)
	b := s.entrarComConta()
	if _, m := s.chamar("GET", "/ia", b, nil); m["disponivel"] != false {
		t.Fatalf("sem IA: %v", m)
	}
	if st, m := s.chamar("POST", "/tarefas/"+id+"/sugerir-reflexao", b, nil); st != 503 || m["codigo"] != "ia_nao_configurada" {
		t.Fatalf("503: %d %v", st, m)
	}
}

func instanteIgual(a, b string) bool {
	x, e1 := time.Parse(time.RFC3339, a)
	y, e2 := time.Parse(time.RFC3339, b)
	return e1 == nil && e2 == nil && x.Equal(y)
}
