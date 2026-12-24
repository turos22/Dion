package http

import (
	"context"
	"net/http"
	"os"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/calendario"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
)

const prefixoAPI = "/api/v1"

type Dependencias struct {
	Contas     *contas.Servico
	Google     contas.VerificadorIDToken
	Cadastros  *cadastros.Repositorio
	Tarefas    *tarefas.Servico
	Calendario *calendario.Consulta
	Pool       *pgxpool.Pool
}

type servidor struct {
	d Dependencias
}

var _ StrictServerInterface = (*servidor)(nil)

func Montar(d Dependencias) http.Handler {
	estrito := NewStrictHandlerWithOptions(&servidor{d: d}, nil, StrictHTTPServerOptions{
		RequestErrorHandlerFunc:  erroDeRequisicao,
		ResponseErrorHandlerFunc: escreverErro,
	})
	rotas := HandlerWithOptions(estrito, StdHTTPServerOptions{
		BaseURL:          prefixoAPI,
		ErrorHandlerFunc: erroDeRequisicao,
	})
	return borda(d.Contas, os.Getenv("DION_ATRAS_DE_PROXY") == "1", rotas)
}

func (s *servidor) Saude(context.Context, SaudeRequestObject) (SaudeResponseObject, error) {
	return Saude200JSONResponse{Status: "ok"}, nil
}

func (s *servidor) ListarSetores(context.Context, ListarSetoresRequestObject) (ListarSetoresResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) CriarSetor(context.Context, CriarSetorRequestObject) (CriarSetorResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) EditarSetor(context.Context, EditarSetorRequestObject) (EditarSetorResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) ArquivarSetor(context.Context, ArquivarSetorRequestObject) (ArquivarSetorResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) DesarquivarSetor(context.Context, DesarquivarSetorRequestObject) (DesarquivarSetorResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) ArvoreDoSetor(context.Context, ArvoreDoSetorRequestObject) (ArvoreDoSetorResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) ListarCategorias(context.Context, ListarCategoriasRequestObject) (ListarCategoriasResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) CriarCategoria(context.Context, CriarCategoriaRequestObject) (CriarCategoriaResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) EditarCategoria(context.Context, EditarCategoriaRequestObject) (EditarCategoriaResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) ExcluirCategoria(context.Context, ExcluirCategoriaRequestObject) (ExcluirCategoriaResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) ListarOrigens(context.Context, ListarOrigensRequestObject) (ListarOrigensResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) CriarOrigem(context.Context, CriarOrigemRequestObject) (CriarOrigemResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) EditarOrigem(context.Context, EditarOrigemRequestObject) (EditarOrigemResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) ExcluirOrigem(context.Context, ExcluirOrigemRequestObject) (ExcluirOrigemResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) CriarTarefa(context.Context, CriarTarefaRequestObject) (CriarTarefaResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) ObterTarefa(context.Context, ObterTarefaRequestObject) (ObterTarefaResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) EditarTarefa(context.Context, EditarTarefaRequestObject) (EditarTarefaResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) ExcluirTarefa(context.Context, ExcluirTarefaRequestObject) (ExcluirTarefaResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) MoverTarefa(context.Context, MoverTarefaRequestObject) (MoverTarefaResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) ConcluirTarefa(context.Context, ConcluirTarefaRequestObject) (ConcluirTarefaResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) CancelarTarefa(context.Context, CancelarTarefaRequestObject) (CancelarTarefaResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) ReabrirTarefa(context.Context, ReabrirTarefaRequestObject) (ReabrirTarefaResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) MarcarOcorrencia(context.Context, MarcarOcorrenciaRequestObject) (MarcarOcorrenciaResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) ObterHoje(context.Context, ObterHojeRequestObject) (ObterHojeResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) CalendarioDia(context.Context, CalendarioDiaRequestObject) (CalendarioDiaResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) CalendarioMes(context.Context, CalendarioMesRequestObject) (CalendarioMesResponseObject, error) {
	return nil, errNaoImplementado
}
func (s *servidor) EmAberto(context.Context, EmAbertoRequestObject) (EmAbertoResponseObject, error) {
	return nil, errNaoImplementado
}
