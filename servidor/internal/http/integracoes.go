package http

import (
	"context"
	"errors"
	"log/slog"
	"net/url"
	"strings"

	"github.com/turos22/Dion/servidor/internal/agenda"
)

const paginaEstadoInvalido = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Dion</title></head>` +
	`<body><p>Link expirado. Volte ao Dion e tente de novo.</p></body></html>`

func (s *servidor) integracao() *agenda.Integracao {
	if s.d.Integracao != nil {
		return s.d.Integracao
	}
	return agenda.NovaIntegracao(s.d.Pool, nil, "", nil, nil)
}

func (s *servidor) SituacaoGoogle(ctx context.Context, _ SituacaoGoogleRequestObject) (SituacaoGoogleResponseObject, error) {
	sit, err := s.integracao().Situacao(ctx, UsuarioDe(ctx))
	if err != nil {
		return nil, err
	}
	return SituacaoGoogle200JSONResponse{Configurada: sit.Configurada, Conectada: sit.Conectada, Revogada: sit.Revogada,
		UltimoEnvio: sit.UltimoEnvio, UltimoErro: sit.UltimoErro}, nil
}

func (s *servidor) ConectarGoogle(ctx context.Context, r ConectarGoogleRequestObject) (ConectarGoogleResponseObject, error) {
	u, err := s.integracao().URLAutorizacao(ctx, UsuarioDe(ctx), r.Body.Volta)
	if err != nil {
		return nil, err
	}
	return ConectarGoogle200JSONResponse{Url: u}, nil
}

func (s *servidor) DesconectarGoogle(ctx context.Context, _ DesconectarGoogleRequestObject) (DesconectarGoogleResponseObject, error) {
	if err := s.integracao().Desconectar(ctx, UsuarioDe(ctx)); err != nil {
		return nil, err
	}
	return DesconectarGoogle204Response{}, nil
}

func comResultado(volta, resultado string) string {
	sep := "?"
	if strings.Contains(volta, "?") {
		sep = "&"
	}
	return volta + sep + "google=" + url.QueryEscape(resultado)
}

func (s *servidor) RetornoGoogle(ctx context.Context, r RetornoGoogleRequestObject) (RetornoGoogleResponseObject, error) {
	integ := s.integracao()
	estado := valor(r.Params.State)
	var volta string
	var err error
	resultado := "conectado"
	if r.Params.Error != nil {
		volta, err = integ.Cancelar(ctx, estado)
		resultado = "negado"
	} else {
		volta, err = integ.Retorno(ctx, valor(r.Params.Code), estado)
	}
	switch {
	case errors.Is(err, agenda.ErrEstadoInvalido):
		return RetornoGoogle400TexthtmlResponse{Body: strings.NewReader(paginaEstadoInvalido), ContentLength: int64(len(paginaEstadoInvalido))}, nil
	case err != nil && volta != "":
		slog.Error("falha ao conectar Google Agenda", "erro", err)
		resultado = "erro"
	case err != nil:
		return nil, err
	}
	return RetornoGoogle302Response{Headers: RetornoGoogle302ResponseHeaders{Location: comResultado(volta, resultado)}}, nil
}
