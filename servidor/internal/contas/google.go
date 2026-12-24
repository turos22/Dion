package contas

import (
	"context"
	"errors"
	"fmt"
	"slices"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const emissorGoogle = "https://accounts.google.com"

var ErrContaInexistente = errors.New("conta inexistente")

type IdentidadeGoogle struct {
	Sub             string
	Email           string
	EmailVerificado bool
}

type VerificadorIDToken interface {
	Verificar(ctx context.Context, idToken string) (IdentidadeGoogle, error)
}

type verificadorGoogle struct {
	verificador *oidc.IDTokenVerifier
	clientIDs   []string
}

func NovoVerificadorGoogle(ctx context.Context, clientIDs []string) (VerificadorIDToken, error) {
	if len(clientIDs) == 0 || slices.Contains(clientIDs, "") {
		return nil, errors.New("client IDs do Google ausentes ou vazios")
	}
	provedor, err := oidc.NewProvider(ctx, emissorGoogle)
	if err != nil {
		return nil, fmt.Errorf("descobrir provedor do Google: %w", err)
	}
	return &verificadorGoogle{
		verificador: provedor.Verifier(&oidc.Config{SkipClientIDCheck: true}),
		clientIDs:   slices.Clone(clientIDs),
	}, nil
}

func (v *verificadorGoogle) Verificar(ctx context.Context, idToken string) (IdentidadeGoogle, error) {
	t, err := v.verificador.Verify(ctx, idToken)
	if err != nil {
		return IdentidadeGoogle{}, err
	}
	if !slices.ContainsFunc(t.Audience, func(a string) bool { return slices.Contains(v.clientIDs, a) }) {
		return IdentidadeGoogle{}, errors.New("audience não autorizada")
	}
	var c struct {
		Email           string `json:"email"`
		EmailVerificado bool   `json:"email_verified"`
	}
	if err := t.Claims(&c); err != nil {
		return IdentidadeGoogle{}, err
	}
	return IdentidadeGoogle{Sub: t.Subject, Email: c.Email, EmailVerificado: c.EmailVerificado}, nil
}

func (s *Servico) EntrarComGoogle(ctx context.Context, v VerificadorIDToken, idToken, ip string) (Sessao, error) {
	if !s.porIP.Permitir(ip) {
		return Sessao{}, ErrLimiteTentativas
	}
	ident, err := v.Verificar(ctx, idToken)
	if err != nil || ident.Sub == "" {
		return Sessao{}, ErrCredenciais
	}
	var id uuid.UUID
	err = s.pool.QueryRow(ctx, `SELECT id FROM usuarios WHERE google_sub = $1`, ident.Sub).Scan(&id)
	if err == nil {
		return s.novaSessao(ctx, id)
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return Sessao{}, fmt.Errorf("entrar com google: %w", err)
	}
	if !ident.EmailVerificado {
		return Sessao{}, ErrContaInexistente
	}
	err = s.pool.QueryRow(ctx, `SELECT id FROM usuarios WHERE lower(email) = $1 AND google_sub IS NULL`, normalizar(ident.Email)).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return Sessao{}, ErrContaInexistente
	}
	if err != nil {
		return Sessao{}, fmt.Errorf("entrar com google: %w", err)
	}
	tag, err := s.pool.Exec(ctx, `UPDATE usuarios SET google_sub = $1 WHERE id = $2 AND google_sub IS NULL`, ident.Sub, id)
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return Sessao{}, ErrCredenciais
	}
	if err != nil {
		return Sessao{}, fmt.Errorf("vincular google: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return Sessao{}, ErrCredenciais
	}
	return s.novaSessao(ctx, id)
}
