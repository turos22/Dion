package contas

import (
	"context"
	"errors"
	"testing"
)

type verificadorFalso struct {
	identidade IdentidadeGoogle
	err        error
}

func (v verificadorFalso) Verificar(context.Context, string) (IdentidadeGoogle, error) {
	return v.identidade, v.err
}

func (c *cenario) subDoUsuario(t *testing.T, endereco string) *string {
	t.Helper()
	var sub *string
	if err := c.s.pool.QueryRow(c.ctx, `SELECT google_sub FROM usuarios WHERE lower(email) = lower($1)`, endereco).Scan(&sub); err != nil {
		t.Fatal(err)
	}
	return sub
}

func TestGoogleVinculaPorEmail(t *testing.T) {
	c := novoCenario(t)
	if _, err := c.s.CriarConta(c.ctx, "Ana", "a@x.com"); err != nil {
		t.Fatal(err)
	}
	v := verificadorFalso{identidade: IdentidadeGoogle{Sub: "sub1", Email: "A@X.com", EmailVerificado: true}}
	sessao, err := c.s.EntrarComGoogle(c.ctx, v, "tok", "1.1.1.1")
	if err != nil {
		t.Fatal(err)
	}
	if sessao.Acesso == "" || sessao.Renovacao == "" {
		t.Fatal("sessão vazia")
	}
	if sub := c.subDoUsuario(t, "a@x.com"); sub == nil || *sub != "sub1" {
		t.Fatalf("google_sub = %v", sub)
	}
}

func TestGoogleEmailNaoVerificado(t *testing.T) {
	c := novoCenario(t)
	if _, err := c.s.CriarConta(c.ctx, "Ana", "a@x.com"); err != nil {
		t.Fatal(err)
	}
	v := verificadorFalso{identidade: IdentidadeGoogle{Sub: "sub1", Email: "a@x.com", EmailVerificado: false}}
	if _, err := c.s.EntrarComGoogle(c.ctx, v, "tok", "1.1.1.1"); !errors.Is(err, ErrContaInexistente) {
		t.Fatalf("esperava ErrContaInexistente, veio %v", err)
	}
	if sub := c.subDoUsuario(t, "a@x.com"); sub != nil {
		t.Fatalf("não deveria vincular: %v", *sub)
	}
}

func TestGoogleSemConta(t *testing.T) {
	c := novoCenario(t)
	v := verificadorFalso{identidade: IdentidadeGoogle{Sub: "sub1", Email: "z@x.com", EmailVerificado: true}}
	if _, err := c.s.EntrarComGoogle(c.ctx, v, "tok", "1.1.1.1"); !errors.Is(err, ErrContaInexistente) {
		t.Fatalf("esperava ErrContaInexistente, veio %v", err)
	}
}

func TestGoogleSubConhecido(t *testing.T) {
	c := novoCenario(t)
	if _, err := c.s.CriarConta(c.ctx, "Ana", "a@x.com"); err != nil {
		t.Fatal(err)
	}
	v := verificadorFalso{identidade: IdentidadeGoogle{Sub: "sub1", Email: "a@x.com", EmailVerificado: true}}
	if _, err := c.s.EntrarComGoogle(c.ctx, v, "tok", "1.1.1.1"); err != nil {
		t.Fatal(err)
	}
	if _, err := c.s.pool.Exec(c.ctx, `UPDATE usuarios SET email = 'novo@x.com' WHERE google_sub = 'sub1'`); err != nil {
		t.Fatal(err)
	}
	v.identidade.Email = "a@x.com"
	if _, err := c.s.EntrarComGoogle(c.ctx, v, "tok", "1.1.1.1"); err != nil {
		t.Fatalf("esperava entrar pelo sub, veio %v", err)
	}
}

func TestGoogleTokenInvalido(t *testing.T) {
	c := novoCenario(t)
	v := verificadorFalso{err: errors.New("assinatura ruim")}
	if _, err := c.s.EntrarComGoogle(c.ctx, v, "tok", "1.1.1.1"); !errors.Is(err, ErrCredenciais) {
		t.Fatalf("esperava ErrCredenciais, veio %v", err)
	}
}

func TestGoogleLimiteIP(t *testing.T) {
	c := novoCenario(t)
	v := verificadorFalso{err: errors.New("ruim")}
	for i := 0; i < 20; i++ {
		_, _ = c.s.EntrarComGoogle(c.ctx, v, "tok", "9.9.9.9")
	}
	if _, err := c.s.EntrarComGoogle(c.ctx, v, "tok", "9.9.9.9"); !errors.Is(err, ErrLimiteTentativas) {
		t.Fatalf("esperava ErrLimiteTentativas, veio %v", err)
	}
}

func TestGoogleSubJaVinculadoAOutraConta(t *testing.T) {
	c := novoCenario(t)
	for _, e := range []string{"a@x.com", "b@x.com"} {
		if _, err := c.s.CriarConta(c.ctx, "N", e); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := c.s.EntrarComGoogle(c.ctx, verificadorFalso{identidade: IdentidadeGoogle{Sub: "s", Email: "a@x.com", EmailVerificado: true}}, "t", "1.1.1.1"); err != nil {
		t.Fatal(err)
	}
	sessao, err := c.s.EntrarComGoogle(c.ctx, verificadorFalso{identidade: IdentidadeGoogle{Sub: "s", Email: "b@x.com", EmailVerificado: true}}, "t", "1.1.1.1")
	if err != nil {
		t.Fatalf("sub conhecido deve entrar na conta dona do sub: %v", err)
	}
	dono, err := c.s.Autenticar(c.ctx, sessao.Acesso)
	if err != nil {
		t.Fatal(err)
	}
	var emailDono string
	if err := c.s.pool.QueryRow(c.ctx, `SELECT email FROM usuarios WHERE id = $1`, dono).Scan(&emailDono); err != nil {
		t.Fatal(err)
	}
	if emailDono != "a@x.com" {
		t.Fatalf("sessão pertence a %q, esperava a@x.com (dono do sub)", emailDono)
	}
	if sub := c.subDoUsuario(t, "b@x.com"); sub != nil {
		t.Fatalf("google_sub de b@x.com = %v, esperava NULL", *sub)
	}
}

func TestNovoVerificadorGoogleRejeitaClientIDsVazios(t *testing.T) {
	if _, err := NovoVerificadorGoogle(context.Background(), nil); err == nil {
		t.Fatal("esperava erro")
	}
	if _, err := NovoVerificadorGoogle(context.Background(), []string{""}); err == nil {
		t.Fatal("esperava erro para client ID vazio")
	}
}
