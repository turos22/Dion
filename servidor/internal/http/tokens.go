package http

import (
	"context"
	"errors"
	"fmt"

	"github.com/turos22/Dion/servidor/internal/ia"
	"github.com/turos22/Dion/servidor/internal/tokens"
)

func tokenAPI(t tokens.Token) TokenAcesso {
	return TokenAcesso{Id: t.ID, Nome: t.Nome, CriadoEm: t.CriadoEm, UltimoUsoEm: t.UltimoUsoEm}
}

func (s *servidor) ListarTokens(ctx context.Context, _ ListarTokensRequestObject) (ListarTokensResponseObject, error) {
	l, err := s.d.Tokens.Listar(ctx, UsuarioDe(ctx))
	if err != nil {
		return nil, err
	}
	return ListarTokens200JSONResponse(converter(l, tokenAPI)), nil
}

func (s *servidor) CriarToken(ctx context.Context, r CriarTokenRequestObject) (CriarTokenResponseObject, error) {
	if r.Body == nil {
		return nil, fmt.Errorf("%w: corpo obrigatório", errValidacao)
	}
	t, segredo, err := s.d.Tokens.Criar(ctx, UsuarioDe(ctx), r.Body.Nome)
	if errors.Is(err, tokens.ErrNomeInvalido) {
		return nil, fmt.Errorf("%w: %v", errValidacao, err)
	}
	if err != nil {
		return nil, err
	}
	return CriarToken201JSONResponse(TokenCriado{Token: tokenAPI(t), Segredo: segredo}), nil
}

func (s *servidor) RevogarToken(ctx context.Context, r RevogarTokenRequestObject) (RevogarTokenResponseObject, error) {
	if err := s.d.Tokens.Revogar(ctx, UsuarioDe(ctx), r.Id); err != nil {
		return nil, err
	}
	return RevogarToken204Response{}, nil
}

func recomendacaoAPI(r ia.Recomendacao) Recomendacao {
	return Recomendacao{Id: r.ID, Ordem: r.Ordem, Titulo: r.Titulo, Motivo: r.Motivo, TarefaId: r.TarefaID}
}

func (s *servidor) RecomendacoesDeHoje(ctx context.Context, _ RecomendacoesDeHojeRequestObject) (RecomendacoesDeHojeResponseObject, error) {
	if s.d.Recomendador == nil {
		return RecomendacoesDeHoje200JSONResponse{}, nil
	}
	l, err := s.d.Recomendador.Hoje(ctx, UsuarioDe(ctx))
	if err != nil {
		return nil, err
	}
	return RecomendacoesDeHoje200JSONResponse(converter(l, recomendacaoAPI)), nil
}

func (s *servidor) DispensarRecomendacao(ctx context.Context, r DispensarRecomendacaoRequestObject) (DispensarRecomendacaoResponseObject, error) {
	if s.d.Recomendador == nil {
		return nil, ia.ErrNaoEncontrado
	}
	if err := s.d.Recomendador.Dispensar(ctx, UsuarioDe(ctx), r.Id); err != nil {
		return nil, err
	}
	return DispensarRecomendacao204Response{}, nil
}
