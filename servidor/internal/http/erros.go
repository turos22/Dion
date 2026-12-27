package http

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"

	"github.com/turos22/Dion/servidor/internal/agenda"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/ia"
	"github.com/turos22/Dion/servidor/internal/rotinas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
	"github.com/turos22/Dion/servidor/internal/tokens"
)

var (
	errValidacao      = errors.New("dados inválidos")
	errNaoAutenticado = errors.New("não autenticado")
)

type erroHTTP struct {
	status   int
	codigo   string
	mensagem string
	detalhes map[string]any
}

func emQualquer(err error, alvos ...error) bool {
	for _, a := range alvos {
		if errors.Is(err, a) {
			return true
		}
	}
	return false
}

func periodoAPI(p tarefas.Periodo) Periodo {
	return Periodo{Inicio: p.Inicio, Fim: p.Fim}
}

func mapearErro(err error) erroHTTP {
	var conflito tarefas.ErrConflitoPeriodo
	var filhos tarefas.ErrFilhosAbertos
	var fora tarefas.ErrForaDoPeriodo
	switch {
	case errors.Is(err, errIANaoConfigurada):
		return erroHTTP{status: http.StatusServiceUnavailable, codigo: "ia_nao_configurada", mensagem: err.Error()}
	case errors.Is(err, ia.ErrTeto):
		return erroHTTP{status: http.StatusTooManyRequests, codigo: "teto_ia", mensagem: err.Error()}
	case errors.Is(err, ia.ErrRecusa):
		return erroHTTP{status: http.StatusUnprocessableEntity, codigo: "recusa_ia", mensagem: err.Error()}
	case errors.Is(err, ia.ErrPropostaResolvida):
		return erroHTTP{status: http.StatusConflict, codigo: "proposta_resolvida", mensagem: err.Error()}
	case emQualquer(err, errValidacao, ia.ErrTextoInvalido, tarefas.ErrValidacao, contas.ErrSenhaFraca, cadastros.ErrPrefixoInvalido, cadastros.ErrValidacao, rotinas.ErrValidacao,
		tarefas.ErrRegraInvalida, tarefas.ErrPeriodoInvertido, contas.ErrPreferenciaInvalida, agenda.ErrVoltaInvalida):
		return erroHTTP{status: http.StatusBadRequest, codigo: "validacao", mensagem: err.Error()}
	case emQualquer(err, errNaoAutenticado, contas.ErrCredenciais, contas.ErrSessaoInvalida, contas.ErrTokenInvalido):
		return erroHTTP{status: http.StatusUnauthorized, codigo: "nao_autenticado", mensagem: err.Error()}
	case errors.Is(err, contas.ErrContaInexistente):
		return erroHTTP{status: http.StatusForbidden, codigo: "conta_inexistente", mensagem: err.Error()}
	case emQualquer(err, contas.ErrNaoEncontrado, cadastros.ErrNaoEncontrado, tarefas.ErrNaoEncontrado, rotinas.ErrNaoEncontrado, ia.ErrNaoEncontrado, tokens.ErrNaoEncontrado):
		return erroHTTP{status: http.StatusNotFound, codigo: "nao_encontrado", mensagem: err.Error()}
	case emQualquer(err, contas.ErrDuplicado, cadastros.ErrDuplicado):
		return erroHTTP{status: http.StatusConflict, codigo: "duplicado", mensagem: err.Error()}
	case errors.As(err, &conflito):
		afetadas := make([]Ajuste, 0, len(conflito.Afetadas))
		for _, a := range conflito.Afetadas {
			afetadas = append(afetadas, Ajuste{TarefaId: a.TarefaID, Codigo: a.Codigo, Nome: a.Nome,
				Atual: periodoAPI(a.Atual), Ajustado: periodoAPI(a.Ajustado)})
		}
		return erroHTTP{status: http.StatusConflict, codigo: "conflito_periodo", mensagem: err.Error(),
			detalhes: map[string]any{"afetadas": afetadas}}
	case errors.As(err, &filhos):
		return erroHTTP{status: http.StatusConflict, codigo: "filhos_abertos", mensagem: err.Error(),
			detalhes: map[string]any{"quantidade": filhos.Quantidade}}
	case errors.As(err, &fora):
		return erroHTTP{status: http.StatusUnprocessableEntity, codigo: "fora_do_periodo", mensagem: err.Error(),
			detalhes: map[string]any{"limite": periodoAPI(fora.Limite)}}
	case errors.Is(err, tarefas.ErrCiclo):
		return erroHTTP{status: http.StatusUnprocessableEntity, codigo: "ciclo", mensagem: err.Error()}
	case errors.Is(err, tarefas.ErrSetorArquivado):
		return erroHTTP{status: http.StatusUnprocessableEntity, codigo: "setor_arquivado", mensagem: err.Error()}
	case emQualquer(err, tarefas.ErrSetorObrigatorio, tarefas.ErrSetorDivergente, tarefas.ErrRecorrenteSemFilhos,
		tarefas.ErrNaoRecorrente, tarefas.ErrOcorrenciaInexistente):
		return erroHTTP{status: http.StatusUnprocessableEntity, codigo: "regra_violada", mensagem: err.Error()}
	case errors.Is(err, agenda.ErrNaoConfigurada):
		return erroHTTP{status: http.StatusServiceUnavailable, codigo: "integracao_nao_configurada", mensagem: err.Error()}
	case errors.Is(err, errFotoGrande):
		return erroHTTP{status: http.StatusRequestEntityTooLarge, codigo: "foto_grande", mensagem: err.Error()}
	case errors.Is(err, errTipoInvalido):
		return erroHTTP{status: http.StatusUnsupportedMediaType, codigo: "tipo_invalido", mensagem: err.Error()}
	case errors.Is(err, contas.ErrLimiteTentativas):
		return erroHTTP{status: http.StatusTooManyRequests, codigo: "limite_tentativas", mensagem: err.Error()}
	}
	return erroHTTP{status: http.StatusInternalServerError, codigo: "interno", mensagem: "erro interno"}
}

func escreverJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func escreverErro(w http.ResponseWriter, r *http.Request, err error) {
	e := mapearErro(err)
	if e.status == http.StatusInternalServerError {
		slog.Error("erro interno", "metodo", r.Method, "caminho", r.URL.Path, "erro", err)
	}
	corpo := Erro{Codigo: e.codigo, Mensagem: e.mensagem}
	if e.detalhes != nil {
		corpo.Detalhes = &e.detalhes
	}
	escreverJSON(w, e.status, corpo)
}

func erroDeRequisicao(w http.ResponseWriter, r *http.Request, err error) {
	escreverJSON(w, http.StatusBadRequest, Erro{Codigo: "validacao", Mensagem: "requisição inválida: " + err.Error()})
}
