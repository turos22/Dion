package ia

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"github.com/anthropics/anthropic-sdk-go"
	"github.com/anthropics/anthropic-sdk-go/option"
)

const ModeloPadrao = "claude-opus-5-5"

// Claude é o Provedor com a API do Claude (SDK oficial, Beta Messages com streaming).
type Claude struct {
	cliente anthropic.Client
	Modelo  string
	// Esforco vai em output_config.effort ("low", "medium", "high", "xhigh" ou "max").
	Esforco string
}

func NovoClaude(chave, esforco string) *Claude {
	return &Claude{cliente: anthropic.NewClient(option.WithAPIKey(chave)), Modelo: ModeloPadrao, Esforco: esforco}
}

func (c *Claude) montarParametros(p Pedido) (anthropic.BetaMessageNewParams, error) {
	msgs := make([]anthropic.BetaMessageParam, 0, len(p.Mensagens))
	for i, bruta := range p.Mensagens {
		var m anthropic.BetaMessageParam
		if err := json.Unmarshal(bruta, &m); err != nil {
			return anthropic.BetaMessageNewParams{}, fmt.Errorf("mensagem %d do histórico: %w", i, err)
		}
		msgs = append(msgs, m)
	}
	max := p.MaxTokens
	if max == 0 {
		max = 8000
	}
	params := anthropic.BetaMessageNewParams{
		Model:     anthropic.Model(c.Modelo),
		MaxTokens: max,
		Messages:  msgs,
		// Opus 5.5: pensamento sempre adaptativo; a profundidade vem do effort.
		Thinking:     anthropic.BetaThinkingConfigParamUnion{OfAdaptive: &anthropic.BetaThinkingConfigAdaptiveParam{}},
		OutputConfig: anthropic.BetaOutputConfigParam{Effort: anthropic.BetaOutputConfigEffort(c.Esforco)},
		// Recusa de um classificador é refeita no modelo de reserva recomendado, na mesma chamada.
		Fallbacks: anthropic.BetaFallbacksParamOfDefault(),
		Betas:     []anthropic.AnthropicBeta{anthropic.AnthropicBetaServerSideFallback2026_07_01},
	}
	if p.Sistema != "" {
		// O cache no último bloco do system cobre ferramentas + system.
		params.System = []anthropic.BetaTextBlockParam{{Text: p.Sistema, CacheControl: anthropic.NewBetaCacheControlEphemeralParam()}}
	}
	if p.Formato != nil {
		params.OutputConfig.Format = anthropic.BetaJSONOutputFormatParam{Schema: p.Formato}
	}
	for _, f := range p.Ferramentas {
		props, _ := f.Esquema["properties"].(map[string]any)
		req, _ := f.Esquema["required"].([]string)
		params.Tools = append(params.Tools, anthropic.BetaToolUnionParam{OfTool: &anthropic.BetaToolParam{
			Name:        f.Nome,
			Description: anthropic.String(f.Descricao),
			Strict:      anthropic.Bool(true),
			InputSchema: anthropic.BetaToolInputSchemaParam{Properties: props, Required: req,
				ExtraFields: map[string]any{"additionalProperties": false}},
		}})
	}
	return params, nil
}

// respostaDe converte a mensagem acumulada. Recusa é tratada antes de ler o conteúdo: a saída parcial é descartada.
func respostaDe(m *anthropic.BetaMessage) (Resposta, error) {
	r := Resposta{Parada: string(m.StopReason), Modelo: string(m.Model), Uso: Uso{
		Entrada: m.Usage.InputTokens, Saida: m.Usage.OutputTokens,
		CacheLeitura: m.Usage.CacheReadInputTokens, CacheEscrita: m.Usage.CacheCreationInputTokens,
	}}
	if m.StopReason == anthropic.BetaStopReasonRefusal {
		return r, nil
	}
	conteudo, err := json.Marshal(m.ToParam())
	if err != nil {
		return Resposta{}, err
	}
	r.Conteudo = conteudo
	var texto strings.Builder
	for _, b := range m.Content {
		switch v := b.AsAny().(type) {
		case anthropic.BetaTextBlock:
			texto.WriteString(v.Text)
		case anthropic.BetaToolUseBlock:
			r.Chamadas = append(r.Chamadas, Chamada{ID: v.ID, Nome: v.Name, Entrada: json.RawMessage(v.JSON.Input.Raw())})
		}
	}
	r.Texto = texto.String()
	return r, nil
}

func (c *Claude) Gerar(ctx context.Context, p Pedido, aoTexto func(string)) (Resposta, error) {
	params, err := c.montarParametros(p)
	if err != nil {
		return Resposta{}, err
	}
	fluxo := c.cliente.Beta.Messages.NewStreaming(ctx, params)
	defer fluxo.Close()
	msg := anthropic.BetaMessage{}
	for fluxo.Next() {
		ev := fluxo.Current()
		if err := msg.Accumulate(ev); err != nil {
			return Resposta{}, err
		}
		if d, ok := ev.AsAny().(anthropic.BetaRawContentBlockDeltaEvent); ok && aoTexto != nil {
			if t, ok := d.Delta.AsAny().(anthropic.BetaTextDelta); ok {
				aoTexto(t.Text)
			}
		}
	}
	if err := fluxo.Err(); err != nil {
		return Resposta{}, err
	}
	return respostaDe(&msg)
}
