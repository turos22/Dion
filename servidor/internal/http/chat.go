package http

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/ia"
)

var (
	errIANaoConfigurada = errors.New("a IA não está configurada neste servidor")
	rotaMensagensChat   = regexp.MustCompile(`^` + prefixoAPI + `/chat/conversas/([^/]+)/mensagens$`)
)

func vazioParaNil(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

func propostaAPI(p ia.Proposta) PropostaTarefa {
	r := PropostaTarefa{Id: p.ID, ConversaId: p.ConversaID, Nome: p.Dados.Nome, AreaId: p.Dados.SetorID, AreaNome: p.Dados.SetorNome,
		Estado: PropostaTarefaEstado(p.Estado), TarefaId: p.TarefaID, Data: vazioParaNil(p.Dados.Data), Hora: vazioParaNil(p.Dados.Hora),
		Descricao: vazioParaNil(p.Dados.Descricao)}
	if p.Dados.Prioridade != "" {
		pr := Prioridade(p.Dados.Prioridade)
		r.Prioridade = &pr
	}
	return r
}

func conversaAPI(c ia.Conversa) Conversa {
	return Conversa{Id: c.ID, Titulo: c.Titulo, CriadaEm: c.CriadaEm, AlteradaEm: c.AlteradaEm}
}

func (s *servidor) chat() (*ia.Chat, error) {
	if s.d.Chat == nil {
		return nil, errIANaoConfigurada
	}
	return s.d.Chat, nil
}

func (s *servidor) ListarConversas(ctx context.Context, _ ListarConversasRequestObject) (ListarConversasResponseObject, error) {
	c, err := s.chat()
	if err != nil {
		return nil, err
	}
	l, err := c.Repositorio().ListarConversas(ctx, UsuarioDe(ctx))
	if err != nil {
		return nil, err
	}
	return ListarConversas200JSONResponse(converter(l, conversaAPI)), nil
}

func (s *servidor) CriarConversa(ctx context.Context, _ CriarConversaRequestObject) (CriarConversaResponseObject, error) {
	c, err := s.chat()
	if err != nil {
		return nil, err
	}
	x, err := c.Repositorio().CriarConversa(ctx, UsuarioDe(ctx))
	if err != nil {
		return nil, err
	}
	return CriarConversa201JSONResponse(conversaAPI(x)), nil
}

func (s *servidor) ObterConversa(ctx context.Context, r ObterConversaRequestObject) (ObterConversaResponseObject, error) {
	c, err := s.chat()
	if err != nil {
		return nil, err
	}
	u := UsuarioDe(ctx)
	repo := c.Repositorio()
	conv, err := repo.ObterConversa(ctx, u, r.Id)
	if err != nil {
		return nil, err
	}
	ms, err := repo.Mensagens(ctx, u, r.Id)
	if err != nil {
		return nil, err
	}
	ps, err := repo.PropostasDaConversa(ctx, u, r.Id)
	if err != nil {
		return nil, err
	}
	visiveis := make([]MensagemChat, 0, len(ms))
	for _, m := range ms {
		if t := ia.TextoVisivel(m.Conteudo); t != "" {
			visiveis = append(visiveis, MensagemChat{Id: m.ID, Papel: MensagemChatPapel(m.Papel), Texto: t})
		}
	}
	return ObterConversa200JSONResponse(ConversaDetalhe{Conversa: conversaAPI(conv), Mensagens: visiveis,
		Propostas: converter(ps, propostaAPI)}), nil
}

// EnviarMensagemChat é atendido por mensagensChat (SSE com flush); o strict handler nunca chega aqui.
func (s *servidor) EnviarMensagemChat(context.Context, EnviarMensagemChatRequestObject) (EnviarMensagemChatResponseObject, error) {
	return nil, errors.New("rota de SSE atendida fora do strict handler")
}

type sse struct {
	w       http.ResponseWriter
	f       http.Flusher
	iniciou bool
}

func (e *sse) enviar(evento string, dados any) {
	if !e.iniciou {
		h := e.w.Header()
		h.Set("Content-Type", "text/event-stream")
		h.Set("Cache-Control", "no-cache")
		h.Set("X-Accel-Buffering", "no")
		e.w.WriteHeader(http.StatusOK)
		e.iniciou = true
	}
	b, _ := json.Marshal(dados)
	fmt.Fprintf(e.w, "event: %s\ndata: %s\n\n", evento, b)
	if e.f != nil {
		e.f.Flush()
	}
}

// mensagensChat intercepta POST /chat/conversas/{id}/mensagens para transmitir em SSE.
func (s *servidor) mensagensChat(proximo http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		m := rotaMensagensChat.FindStringSubmatch(r.URL.Path)
		if r.Method != http.MethodPost || m == nil {
			proximo.ServeHTTP(w, r)
			return
		}
		id, err := uuid.Parse(m[1])
		if err != nil {
			escreverErro(w, r, fmt.Errorf("%w: id inválido", errValidacao))
			return
		}
		var corpo EntradaMensagemChat
		if err := json.NewDecoder(r.Body).Decode(&corpo); err != nil {
			escreverErro(w, r, fmt.Errorf("%w: corpo inválido", errValidacao))
			return
		}
		c, err := s.chat()
		if err != nil {
			escreverErro(w, r, err)
			return
		}
		f, _ := w.(http.Flusher)
		saida := &sse{w: w, f: f}
		err = c.Enviar(r.Context(), UsuarioDe(r.Context()), id, corpo.Texto, func(e ia.Evento) {
			switch e.Tipo {
			case "texto":
				saida.enviar("texto", map[string]string{"texto": e.Texto})
			case "proposta":
				saida.enviar("proposta", propostaAPI(*e.Proposta))
			case "fim":
				saida.enviar("fim", map[string]any{})
			default:
				saida.enviar("erro", map[string]string{"codigo": e.Codigo, "mensagem": e.Mensagem})
			}
		})
		if err != nil {
			if saida.iniciou {
				saida.enviar("erro", map[string]string{"codigo": "interno", "mensagem": "erro interno"})
				return
			}
			escreverErro(w, r, err)
		}
	})
}
