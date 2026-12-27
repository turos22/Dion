package ia

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/datas"
)

const (
	maxVoltas      = 8
	maxTextoChat   = 4000
	maxTitulo      = 60
	maxTokensChat  = 8000
	textoDeRecusa  = "Não posso ajudar com esse pedido."
	operacaoChat   = "chat"
	operacaoSugest = "sugestao"
)

var ErrTextoInvalido = errors.New("mensagem vazia ou longa demais")

// Evento transmitido ao cliente: "texto", "proposta", "fim" ou "erro".
type Evento struct {
	Tipo     string
	Texto    string
	Proposta *Proposta
	Codigo   string
	Mensagem string
}

// Chat conduz a conversa: laço de ferramentas no servidor, histórico só por acréscimo.
type Chat struct {
	pool  *pgxpool.Pool
	repo  *Repositorio
	prov  Provedor
	ferr  *Ferramentas
	teto  float64
	agora func() time.Time
}

func NovoChat(pool *pgxpool.Pool, repo *Repositorio, prov Provedor, ferr *Ferramentas, tetoUSD float64, agora func() time.Time) *Chat {
	return &Chat{pool: pool, repo: repo, prov: prov, ferr: ferr, teto: tetoUSD, agora: agora}
}

func (c *Chat) Repositorio() *Repositorio { return c.repo }

// verificarTeto devolve ErrTeto quando o custo estimado do mês já alcançou o teto.
func (c *Chat) verificarTeto(ctx context.Context) error {
	total, err := c.repo.CustoDoMes(ctx, c.agora())
	if err != nil {
		return err
	}
	if total >= c.teto {
		return ErrTeto
	}
	return nil
}

func (c *Chat) registrar(ctx context.Context, usuarioID uuid.UUID, operacao string, r Resposta) {
	modelo := r.Modelo
	if modelo == "" {
		modelo = ModeloPadrao
	}
	if err := c.repo.RegistrarUso(ctx, usuarioID, operacao, modelo, r.Uso, Custo(r.Uso)); err != nil {
		slog.Error("registrar uso da IA", "erro", err)
	}
}

func (c *Chat) sistema(ctx context.Context, usuarioID uuid.UUID) (string, error) {
	loc, err := contas.Fuso(ctx, c.pool, usuarioID)
	if err != nil {
		return "", err
	}
	hoje := datas.DeInstante(c.agora(), loc)
	return fmt.Sprintf(`Você é o assistente do Dion, um app pessoal de tarefas em árvore, áreas (setores) e rotinas.
Responda em português do Brasil, curto e direto. Hoje é %s (%s), fuso %s.
Use as ferramentas para consultar os dados do usuário em vez de supor. Você só lê dados: não edita, conclui nem exclui.
Para sugerir uma tarefa nova, use propor_tarefa; ela não cria nada, o usuário confirma no cartão.
Não invente ids nem datas; datas no formato YYYY-MM-DD.`, hoje, diasSemana[hoje.DiaDaSemana()], loc), nil
}

var diasSemana = [...]string{"domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"}

// Enviar acrescenta a mensagem do usuário e roda o laço. Erros devolvidos acontecem antes de qualquer
// evento (conversa inexistente, texto inválido, teto); falhas depois disso viram evento "erro".
func (c *Chat) Enviar(ctx context.Context, usuarioID, conversaID uuid.UUID, texto string, emitir func(Evento)) error {
	texto = strings.TrimSpace(texto)
	if texto == "" || utf8.RuneCountInString(texto) > maxTextoChat {
		return ErrTextoInvalido
	}
	conversa, err := c.repo.ObterConversa(ctx, usuarioID, conversaID)
	if err != nil {
		return err
	}
	if err := c.verificarTeto(ctx); err != nil {
		return err
	}
	sistema, err := c.sistema(ctx, usuarioID)
	if err != nil {
		return err
	}
	anteriores, err := c.repo.Mensagens(ctx, usuarioID, conversaID)
	if err != nil {
		return err
	}
	historico := make([]json.RawMessage, 0, len(anteriores)+1)
	for _, m := range anteriores {
		historico = append(historico, m.Conteudo)
	}
	nova := MensagemUsuario(texto)
	if err := c.repo.AcrescentarMensagem(ctx, usuarioID, conversaID, "user", nova); err != nil {
		return err
	}
	historico = append(historico, nova)
	if conversa.Titulo == "" {
		_ = c.repo.DefinirTitulo(ctx, usuarioID, conversaID, titulo(texto))
	}

	falhar := func(codigo, msg string, err error) error {
		if err != nil {
			slog.Error("chat da IA", "codigo", codigo, "erro", err)
		}
		emitir(Evento{Tipo: "erro", Codigo: codigo, Mensagem: msg})
		return nil
	}
	for volta := 0; volta < maxVoltas; volta++ {
		if volta > 0 {
			if err := c.verificarTeto(ctx); errors.Is(err, ErrTeto) {
				return falhar("teto_ia", ErrTeto.Error(), nil)
			} else if err != nil {
				return falhar("interno", "erro interno", err)
			}
		}
		r, err := c.prov.Gerar(ctx, Pedido{Sistema: sistema, Mensagens: historico, Ferramentas: c.ferr.Definicoes(), MaxTokens: maxTokensChat},
			func(t string) { emitir(Evento{Tipo: "texto", Texto: t}) })
		if err != nil {
			return falhar("falha_ia", "a IA não respondeu; tente de novo", err)
		}
		c.registrar(ctx, usuarioID, operacaoChat, r)
		if r.Parada == ParadaRecusa {
			// A saída parcial é descartada; fica no histórico só um aviso curto.
			recusa, _ := json.Marshal(map[string]any{"role": "assistant", "content": []any{map[string]any{"type": "text", "text": textoDeRecusa}}})
			if err := c.repo.AcrescentarMensagem(ctx, usuarioID, conversaID, "assistant", recusa); err != nil {
				return falhar("interno", "erro interno", err)
			}
			return falhar("recusa", textoDeRecusa, nil)
		}
		if err := c.repo.AcrescentarMensagem(ctx, usuarioID, conversaID, "assistant", r.Conteudo); err != nil {
			return falhar("interno", "erro interno", err)
		}
		historico = append(historico, r.Conteudo)
		if r.Parada != ParadaFerramenta || len(r.Chamadas) == 0 {
			emitir(Evento{Tipo: "fim"})
			return nil
		}
		resultados := make([]ResultadoFerramenta, 0, len(r.Chamadas))
		for _, ch := range r.Chamadas {
			res, err := c.ferr.Executar(ctx, usuarioID, conversaID, ch)
			if err != nil {
				slog.Error("ferramenta da IA", "ferramenta", ch.Nome, "erro", err)
				res = Resultado{Texto: "falha interna ao executar a ferramenta", Erro: true}
			}
			if res.Proposta != nil {
				emitir(Evento{Tipo: "proposta", Proposta: res.Proposta})
			}
			resultados = append(resultados, ResultadoFerramenta{ID: ch.ID, Texto: res.Texto, Erro: res.Erro})
		}
		msg := MensagemResultados(resultados)
		if err := c.repo.AcrescentarMensagem(ctx, usuarioID, conversaID, "user", msg); err != nil {
			return falhar("interno", "erro interno", err)
		}
		historico = append(historico, msg)
	}
	return falhar("muitas_voltas", "a IA usou ferramentas demais nesta resposta; tente reformular", nil)
}

func titulo(texto string) string {
	texto = strings.Join(strings.Fields(texto), " ")
	if utf8.RuneCountInString(texto) <= maxTitulo {
		return texto
	}
	r := []rune(texto)
	return strings.TrimSpace(string(r[:maxTitulo-1])) + "…"
}

// TextoVisivel extrai o que o usuário vê de uma mensagem guardada: os blocos de texto.
// Mensagens só com tool_result (ou só pensamento/ferramenta) dão "".
func TextoVisivel(conteudo json.RawMessage) string {
	var m struct {
		Content []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		} `json:"content"`
	}
	if json.Unmarshal(conteudo, &m) != nil {
		return ""
	}
	var b strings.Builder
	for _, bl := range m.Content {
		if bl.Type == "text" {
			b.WriteString(bl.Text)
		}
	}
	return b.String()
}
