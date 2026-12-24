package http

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/jackc/pgx/v5"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/datas"
)

func exigir(campos ...string) error {
	for _, c := range campos {
		if strings.TrimSpace(c) == "" {
			return fmt.Errorf("%w: campo obrigatório vazio", errValidacao)
		}
	}
	return nil
}

func sessaoAPI(s contas.Sessao) Sessao {
	return Sessao{Acesso: s.Acesso, Renovacao: s.Renovacao, AcessoExpira: s.AcessoExpira}
}

func (s *servidor) Entrar(ctx context.Context, r EntrarRequestObject) (EntrarResponseObject, error) {
	if err := exigir(r.Body.Email, r.Body.Senha); err != nil {
		return nil, err
	}
	ses, err := s.d.Contas.Entrar(ctx, r.Body.Email, r.Body.Senha, ipDe(ctx))
	if err != nil {
		return nil, err
	}
	return Entrar200JSONResponse(sessaoAPI(ses)), nil
}

func (s *servidor) Renovar(ctx context.Context, r RenovarRequestObject) (RenovarResponseObject, error) {
	if err := exigir(r.Body.Renovacao); err != nil {
		return nil, err
	}
	ses, err := s.d.Contas.Renovar(ctx, r.Body.Renovacao)
	if err != nil {
		return nil, err
	}
	return Renovar200JSONResponse(sessaoAPI(ses)), nil
}

func (s *servidor) Sair(ctx context.Context, r SairRequestObject) (SairResponseObject, error) {
	if err := exigir(r.Body.Renovacao); err != nil {
		return nil, err
	}
	if err := s.d.Contas.Sair(ctx, r.Body.Renovacao); err != nil {
		return nil, err
	}
	return Sair204Response{}, nil
}

func (s *servidor) EntrarComGoogle(ctx context.Context, r EntrarComGoogleRequestObject) (EntrarComGoogleResponseObject, error) {
	if err := exigir(r.Body.IdToken); err != nil {
		return nil, err
	}
	if s.d.Google == nil {
		return nil, contas.ErrContaInexistente
	}
	ses, err := s.d.Contas.EntrarComGoogle(ctx, s.d.Google, r.Body.IdToken, ipDe(ctx))
	if err != nil {
		return nil, err
	}
	return EntrarComGoogle200JSONResponse(sessaoAPI(ses)), nil
}

func (s *servidor) EsqueciSenha(ctx context.Context, r EsqueciSenhaRequestObject) (EsqueciSenhaResponseObject, error) {
	if err := exigir(r.Body.Email); err != nil {
		return nil, err
	}
	if err := s.d.Contas.EsqueciSenha(ctx, r.Body.Email, ipDe(ctx)); err != nil {
		return nil, err
	}
	return EsqueciSenha204Response{}, nil
}

func (s *servidor) DefinirSenha(ctx context.Context, r DefinirSenhaRequestObject) (DefinirSenhaResponseObject, error) {
	if err := exigir(r.Body.Token, r.Body.Senha); err != nil {
		return nil, err
	}
	if err := s.d.Contas.DefinirSenha(ctx, r.Body.Token, r.Body.Senha); err != nil {
		return nil, err
	}
	return DefinirSenha204Response{}, nil
}

func (s *servidor) TrocarSenha(ctx context.Context, r TrocarSenhaRequestObject) (TrocarSenhaResponseObject, error) {
	if err := exigir(r.Body.Atual, r.Body.Nova); err != nil {
		return nil, err
	}
	if err := s.d.Contas.TrocarSenha(ctx, UsuarioDe(ctx), r.Body.Atual, r.Body.Nova); err != nil {
		return nil, err
	}
	return TrocarSenha204Response{}, nil
}

func (s *servidor) ObterEu(ctx context.Context, _ ObterEuRequestObject) (ObterEuResponseObject, error) {
	eu := Eu{Id: UsuarioDe(ctx)}
	err := s.d.Pool.QueryRow(ctx,
		`SELECT nome, email, senha_hash IS NOT NULL, google_sub IS NOT NULL FROM usuarios WHERE id = $1`,
		eu.Id).Scan(&eu.Nome, &eu.Email, &eu.TemSenha, &eu.GoogleVinculado)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, contas.ErrNaoEncontrado
	}
	if err != nil {
		return nil, fmt.Errorf("obter usuário: %w", err)
	}
	return ObterEu200JSONResponse(eu), nil
}

func preferenciasAPI(p contas.Preferencias) Preferencias {
	return Preferencias{
		Fuso:          p.Fuso,
		ResumoAtivo:   p.ResumoAtivo,
		ResumoHorario: fmt.Sprintf("%02d:%02d", p.ResumoHorario.Hora, p.ResumoHorario.Minuto),
		Tema:          PreferenciasTema(p.Tema),
	}
}

func (s *servidor) ObterPreferencias(ctx context.Context, _ ObterPreferenciasRequestObject) (ObterPreferenciasResponseObject, error) {
	p, err := contas.ObterPreferencias(ctx, s.d.Pool, UsuarioDe(ctx))
	if err != nil {
		return nil, err
	}
	return ObterPreferencias200JSONResponse(preferenciasAPI(p)), nil
}

func (s *servidor) SalvarPreferencias(ctx context.Context, r SalvarPreferenciasRequestObject) (SalvarPreferenciasResponseObject, error) {
	if err := exigir(r.Body.Fuso, r.Body.ResumoHorario, string(r.Body.Tema)); err != nil {
		return nil, err
	}
	h, err := datas.AnalisarHora(r.Body.ResumoHorario)
	if err != nil {
		return nil, fmt.Errorf("%w: resumo_horario", errValidacao)
	}
	p := contas.Preferencias{Fuso: r.Body.Fuso, ResumoAtivo: r.Body.ResumoAtivo, ResumoHorario: h, Tema: string(r.Body.Tema)}
	if err := contas.SalvarPreferencias(ctx, s.d.Pool, UsuarioDe(ctx), p); err != nil {
		return nil, err
	}
	return SalvarPreferencias200JSONResponse(preferenciasAPI(p)), nil
}
