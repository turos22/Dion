package http

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"time"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/datas"
	"github.com/turos22/Dion/servidor/internal/ia"
	"github.com/turos22/Dion/servidor/internal/tarefas"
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

// entradaDaProposta: só data → dia inteiro naquele dia; data e hora → início naquele horário, no fuso do usuário.
func entradaDaProposta(d ia.DadosProposta, loc *time.Location) (tarefas.EntradaTarefa, error) {
	setor := d.SetorID
	e := tarefas.EntradaTarefa{SetorID: &setor, Nome: d.Nome, Descricao: d.Descricao, Prioridade: tarefas.Prioridade(d.Prioridade)}
	if d.Data == "" {
		return e, nil
	}
	dia, err := datas.Analisar(d.Data)
	if err != nil {
		return e, fmt.Errorf("%w: %v", errValidacao, err)
	}
	if d.Hora == "" {
		e.DiaInteiro, e.InicioDia, e.FimDia = true, &dia, &dia
		return e, nil
	}
	h, err := datas.AnalisarHora(d.Hora)
	if err != nil {
		return e, fmt.Errorf("%w: %v", errValidacao, err)
	}
	inicio := time.Date(dia.Ano, dia.Mes, dia.Dia, h.Hora, h.Minuto, 0, 0, loc)
	e.Inicio = &inicio
	return e, nil
}

func (s *servidor) ConfirmarProposta(ctx context.Context, r ConfirmarPropostaRequestObject) (ConfirmarPropostaResponseObject, error) {
	c, err := s.chat()
	if err != nil {
		return nil, err
	}
	u := UsuarioDe(ctx)
	loc, err := contas.Fuso(ctx, s.d.Pool, u)
	if err != nil {
		return nil, err
	}
	p, err := c.Repositorio().ConfirmarProposta(ctx, u, r.Id, func(d ia.DadosProposta) (uuid.UUID, error) {
		e, err := entradaDaProposta(d, loc)
		if err != nil {
			return uuid.Nil, err
		}
		t, err := s.d.Tarefas.Criar(ctx, u, e)
		return t.ID, err
	})
	if err != nil {
		return nil, err
	}
	if s.d.Cutucar != nil {
		s.d.Cutucar(u)
	}
	return ConfirmarProposta200JSONResponse(propostaAPI(p)), nil
}

func (s *servidor) DescartarProposta(ctx context.Context, r DescartarPropostaRequestObject) (DescartarPropostaResponseObject, error) {
	c, err := s.chat()
	if err != nil {
		return nil, err
	}
	u := UsuarioDe(ctx)
	if err := c.Repositorio().ResolverProposta(ctx, u, r.Id, "descartada", nil); err != nil {
		return nil, err
	}
	p, err := c.Repositorio().ObterProposta(ctx, u, r.Id)
	if err != nil {
		return nil, err
	}
	return DescartarProposta200JSONResponse(propostaAPI(p)), nil
}

func (s *servidor) SugerirReflexao(ctx context.Context, r SugerirReflexaoRequestObject) (SugerirReflexaoResponseObject, error) {
	if s.d.Sugestor == nil {
		return nil, errIANaoConfigurada
	}
	x, err := s.d.Sugestor.Sugerir(ctx, UsuarioDe(ctx), r.Id)
	if err != nil {
		return nil, err
	}
	return SugerirReflexao200JSONResponse(Reflexao{Motivo: x.Motivo, Como: x.Como, Porque: x.Porque}), nil
}

func (s *servidor) SituacaoIA(context.Context, SituacaoIARequestObject) (SituacaoIAResponseObject, error) {
	return SituacaoIA200JSONResponse(SituacaoIA{Disponivel: s.d.Chat != nil && s.d.Sugestor != nil}), nil
}
