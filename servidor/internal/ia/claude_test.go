package ia

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/anthropics/anthropic-sdk-go"
)

func pedidoExemplo() Pedido {
	return Pedido{
		Sistema:   "Você é o Dion.",
		Mensagens: []json.RawMessage{MensagemUsuario("olá")},
		Ferramentas: []Ferramenta{{Nome: "listar_areas", Descricao: "Lista as áreas.",
			Esquema: map[string]any{"type": "object", "properties": map[string]any{}, "required": []string{}, "additionalProperties": false}}},
		MaxTokens: 4000,
	}
}

func TestMontarParametros(t *testing.T) {
	c := &Claude{Modelo: ModeloPadrao, Esforco: "low"}
	p, err := c.montarParametros(pedidoExemplo())
	if err != nil {
		t.Fatal(err)
	}
	if len(p.Betas) != 1 || p.Betas[0] != anthropic.AnthropicBetaServerSideFallback2026_07_01 {
		t.Fatalf("betas: %v", p.Betas)
	}
	b, err := json.Marshal(p)
	if err != nil {
		t.Fatal(err)
	}
	var m map[string]any
	_ = json.Unmarshal(b, &m)
	if m["model"] != "claude-opus-5-5" || m["fallbacks"] != "default" {
		t.Fatalf("modelo/fallbacks: %s", b)
	}
	if th := m["thinking"].(map[string]any); th["type"] != "adaptive" || th["budget_tokens"] != nil {
		t.Fatalf("thinking: %v", th)
	}
	if oc := m["output_config"].(map[string]any); oc["effort"] != "low" || oc["format"] != nil {
		t.Fatalf("output_config: %v", oc)
	}
	if _, tem := m["tool_choice"]; tem {
		t.Fatalf("tool_choice não deve ser enviado: %s", b)
	}
	ferr := m["tools"].([]any)[0].(map[string]any)
	if ferr["strict"] != true || ferr["name"] != "listar_areas" {
		t.Fatalf("ferramenta: %v", ferr)
	}
	if esq := ferr["input_schema"].(map[string]any); esq["additionalProperties"] != false {
		t.Fatalf("esquema: %v", esq)
	}
	sis := m["system"].([]any)[0].(map[string]any)
	if sis["cache_control"].(map[string]any)["type"] != "ephemeral" {
		t.Fatalf("cache do system: %v", sis)
	}
	if msgs := m["messages"].([]any); len(msgs) != 1 {
		t.Fatalf("mensagens: %v", msgs)
	}
}

func TestMontarParametrosComFormato(t *testing.T) {
	c := &Claude{Modelo: ModeloPadrao, Esforco: "medium"}
	ped := pedidoExemplo()
	ped.Ferramentas = nil
	ped.Formato = map[string]any{"type": "object", "properties": map[string]any{"motivo": map[string]any{"type": "string"}},
		"required": []string{"motivo"}, "additionalProperties": false}
	p, err := c.montarParametros(ped)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(p)
	s := string(b)
	if !strings.Contains(s, `"format":{"schema":`) || !strings.Contains(s, `"type":"json_schema"`) || !strings.Contains(s, `"effort":"medium"`) {
		t.Fatalf("formato: %s", s)
	}
	if strings.Contains(s, `"tools"`) {
		t.Fatalf("sem ferramentas: %s", s)
	}
}

// O histórico guardado volta à API byte a byte, inclusive thinking blocks com assinatura.
func TestHistoricoIdaEVolta(t *testing.T) {
	bruta := `{"id":"msg_1","type":"message","role":"assistant","model":"claude-opus-5-5","stop_reason":"tool_use",
		"content":[{"type":"thinking","thinking":"","signature":"EqQBCkYIARgCKkD+/sig=="},
		{"type":"text","text":"Vou ver."},
		{"type":"tool_use","id":"toolu_1","name":"listar_areas","input":{}}],
		"usage":{"input_tokens":10,"output_tokens":5}}`
	var msg anthropic.BetaMessage
	if err := json.Unmarshal([]byte(bruta), &msg); err != nil {
		t.Fatal(err)
	}
	r, err := respostaDe(&msg)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(r.Conteudo), `"signature":"EqQBCkYIARgCKkD+/sig=="`) || r.Texto != "Vou ver." ||
		len(r.Chamadas) != 1 || r.Chamadas[0].ID != "toolu_1" || r.Parada != ParadaFerramenta {
		t.Fatalf("resposta: %+v %s", r, r.Conteudo)
	}
	c := &Claude{Modelo: ModeloPadrao, Esforco: "low"}
	ped := pedidoExemplo()
	ped.Mensagens = append(ped.Mensagens, r.Conteudo)
	p, err := c.montarParametros(ped)
	if err != nil {
		t.Fatal(err)
	}
	b, _ := json.Marshal(p.Messages[1])
	if string(b) != string(r.Conteudo) {
		t.Fatalf("histórico alterado:\n%s\n%s", b, r.Conteudo)
	}
}

func TestRecusaDescartaConteudo(t *testing.T) {
	bruta := `{"id":"msg_2","type":"message","role":"assistant","model":"claude-opus-5-5","stop_reason":"refusal",
		"content":[{"type":"text","text":"parcial"}],"usage":{"input_tokens":3,"output_tokens":1}}`
	var msg anthropic.BetaMessage
	_ = json.Unmarshal([]byte(bruta), &msg)
	r, err := respostaDe(&msg)
	if err != nil {
		t.Fatal(err)
	}
	if r.Parada != ParadaRecusa || r.Conteudo != nil || r.Texto != "" || r.Uso.Entrada != 3 {
		t.Fatalf("recusa: %+v", r)
	}
}
