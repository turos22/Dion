package ia

import (
	"context"
	"encoding/json"
	"errors"
	"sync"
)

// Uso são os tokens de uma chamada ao provedor.
type Uso struct {
	Entrada, Saida, CacheLeitura, CacheEscrita int64
}

// Ferramenta é uma ferramenta oferecida à IA; Esquema é o JSON Schema da entrada.
type Ferramenta struct {
	Nome, Descricao string
	Esquema         map[string]any
}

// Pedido é uma chamada ao provedor. Mensagens são mensagens completas ({"role", "content"})
// no formato do provedor, reenviadas exatamente como foram guardadas.
type Pedido struct {
	Sistema     string
	Mensagens   []json.RawMessage
	Ferramentas []Ferramenta
	// Formato, quando presente, é o JSON Schema da saída estruturada.
	Formato   map[string]any
	MaxTokens int64
}

type Chamada struct {
	ID, Nome string
	Entrada  json.RawMessage
}

const (
	ParadaFim        = "end_turn"
	ParadaFerramenta = "tool_use"
	ParadaRecusa     = "refusal"
	ParadaLimite     = "max_tokens"
)

// Resposta de uma chamada. Conteudo é a mensagem do assistente pronta para entrar no histórico
// (inclui os thinking blocks sem alteração). Numa recusa, Conteudo, Texto e Chamadas ficam vazios.
type Resposta struct {
	Conteudo json.RawMessage
	Texto    string
	Chamadas []Chamada
	Parada   string
	Modelo   string
	Uso      Uso
}

// Provedor gera respostas; aoTexto recebe os trechos de texto conforme chegam (pode ser nil).
type Provedor interface {
	Gerar(ctx context.Context, p Pedido, aoTexto func(string)) (Resposta, error)
}

// Falso é um Provedor de teste: devolve as respostas do roteiro em ordem e grava os pedidos.
type Falso struct {
	mu      sync.Mutex
	Roteiro []Resposta
	Erro    error
	Pedidos []Pedido
	Trechos [][]string
}

var ErrRoteiroVazio = errors.New("roteiro do provedor falso acabou")

func (f *Falso) Gerar(_ context.Context, p Pedido, aoTexto func(string)) (Resposta, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	copia := p
	copia.Mensagens = append([]json.RawMessage(nil), p.Mensagens...)
	f.Pedidos = append(f.Pedidos, copia)
	if f.Erro != nil {
		return Resposta{}, f.Erro
	}
	if len(f.Roteiro) == 0 {
		return Resposta{}, ErrRoteiroVazio
	}
	r := f.Roteiro[0]
	f.Roteiro = f.Roteiro[1:]
	var trechos []string
	if len(f.Trechos) > 0 {
		trechos, f.Trechos = f.Trechos[0], f.Trechos[1:]
	} else if r.Texto != "" {
		trechos = []string{r.Texto}
	}
	if aoTexto != nil {
		for _, t := range trechos {
			aoTexto(t)
		}
	}
	return r, nil
}

// MensagemUsuario monta {"role":"user","content":[{"type":"text","text":...}]}.
func MensagemUsuario(texto string) json.RawMessage {
	b, _ := json.Marshal(map[string]any{"role": "user", "content": []any{map[string]any{"type": "text", "text": texto}}})
	return b
}

// MensagemResultados monta a mensagem do usuário com os tool_result de uma volta.
func MensagemResultados(rs []ResultadoFerramenta) json.RawMessage {
	blocos := make([]any, 0, len(rs))
	for _, r := range rs {
		blocos = append(blocos, map[string]any{"type": "tool_result", "tool_use_id": r.ID,
			"content": []any{map[string]any{"type": "text", "text": r.Texto}}, "is_error": r.Erro})
	}
	b, _ := json.Marshal(map[string]any{"role": "user", "content": blocos})
	return b
}

type ResultadoFerramenta struct {
	ID, Texto string
	Erro      bool
}
