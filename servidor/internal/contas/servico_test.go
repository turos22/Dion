package contas

import (
	"context"
	"errors"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/turos22/Dion/servidor/internal/email"
	"github.com/turos22/Dion/servidor/internal/testebanco"
)

const urlPublica = "https://dion.exemplo.com"

type cenario struct {
	ctx   context.Context
	s     *Servico
	falso *email.Falso
	agora time.Time
}

func novoCenario(t *testing.T) *cenario {
	t.Helper()
	c := &cenario{ctx: context.Background(), falso: &email.Falso{}, agora: time.Date(2026, 12, 24, 12, 0, 0, 0, time.UTC)}
	c.s = NovoServico(testebanco.Novo(t), c.falso, urlPublica, func() time.Time { return c.agora })
	return c
}

func tokenDoEmail(t *testing.T, m email.Mensagem) string {
	t.Helper()
	for _, linha := range strings.Split(m.Corpo, "\n") {
		if strings.HasPrefix(linha, urlPublica+"/") {
			u, err := url.Parse(linha)
			if err != nil {
				t.Fatal(err)
			}
			return u.Query().Get("token")
		}
	}
	t.Fatalf("link não encontrado no corpo")
	return ""
}

func (c *cenario) contaComSenha(t *testing.T, endereco, senha string) {
	t.Helper()
	if _, err := c.s.CriarConta(c.ctx, "Ana", endereco); err != nil {
		t.Fatal(err)
	}
	tok := tokenDoEmail(t, c.falso.Enviadas[len(c.falso.Enviadas)-1])
	if err := c.s.DefinirSenha(c.ctx, tok, senha); err != nil {
		t.Fatal(err)
	}
}

func TestCriarContaEnviaBoasVindas(t *testing.T) {
	c := novoCenario(t)
	if _, err := c.s.CriarConta(c.ctx, "Ana", "ana@exemplo.com"); err != nil {
		t.Fatal(err)
	}
	if len(c.falso.Enviadas) != 1 {
		t.Fatalf("esperava 1 mensagem, veio %d", len(c.falso.Enviadas))
	}
	m := c.falso.Enviadas[0]
	if m.Assunto != "Bem-vindo ao Dion" || m.Para != "ana@exemplo.com" {
		t.Fatalf("mensagem inesperada: %+v", m)
	}
	if !strings.Contains(m.Corpo, "\n"+urlPublica+"/definir-senha?token=") || !strings.HasPrefix(m.Corpo, "Olá, Ana.\n\n") {
		t.Fatalf("corpo inesperado")
	}
	if _, err := c.s.CriarConta(c.ctx, "Outra", "ANA@exemplo.com"); !errors.Is(err, ErrDuplicado) {
		t.Fatalf("esperava ErrDuplicado, veio %v", err)
	}
}

func TestDefinirSenhaEEntrar(t *testing.T) {
	c := novoCenario(t)
	if _, err := c.s.CriarConta(c.ctx, "Ana", "ana@exemplo.com"); err != nil {
		t.Fatal(err)
	}
	tok := tokenDoEmail(t, c.falso.Enviadas[0])
	if err := c.s.DefinirSenha(c.ctx, tok, "curta"); !errors.Is(err, ErrSenhaFraca) {
		t.Fatalf("esperava ErrSenhaFraca, veio %v", err)
	}
	if err := c.s.DefinirSenha(c.ctx, tok, "senha-forte-1"); err != nil {
		t.Fatal(err)
	}
	s, err := c.s.Entrar(c.ctx, "Ana@Exemplo.com", "senha-forte-1", "1.1.1.1")
	if err != nil || s.Acesso == "" || s.Renovacao == "" {
		t.Fatalf("entrar: %+v %v", s, err)
	}
	if _, err := c.s.Autenticar(c.ctx, s.Acesso); err != nil {
		t.Fatal(err)
	}
	if err := c.s.DefinirSenha(c.ctx, tok, "senha-forte-2"); !errors.Is(err, ErrTokenInvalido) {
		t.Fatalf("esperava ErrTokenInvalido, veio %v", err)
	}
}

func TestDefinirSenhaTokenExpirado(t *testing.T) {
	c := novoCenario(t)
	if _, err := c.s.CriarConta(c.ctx, "Ana", "ana@exemplo.com"); err != nil {
		t.Fatal(err)
	}
	tok := tokenDoEmail(t, c.falso.Enviadas[0])
	c.agora = c.agora.Add(25 * time.Hour)
	if err := c.s.DefinirSenha(c.ctx, tok, "senha-forte-1"); !errors.Is(err, ErrTokenInvalido) {
		t.Fatalf("esperava ErrTokenInvalido, veio %v", err)
	}
}

func TestEntrarErrado(t *testing.T) {
	c := novoCenario(t)
	c.contaComSenha(t, "ana@exemplo.com", "senha-forte-1")
	if _, err := c.s.CriarConta(c.ctx, "Bia", "bia@exemplo.com"); err != nil {
		t.Fatal(err)
	}
	casos := map[string][2]string{
		"inexistente":  {"ninguem@exemplo.com", "senha-forte-1"},
		"sem senha":    {"bia@exemplo.com", "senha-forte-1"},
		"senha errada": {"ana@exemplo.com", "senha-errada-1"},
	}
	for nome, cs := range casos {
		if _, err := c.s.Entrar(c.ctx, cs[0], cs[1], "1.1.1.1"); !errors.Is(err, ErrCredenciais) {
			t.Errorf("%s: esperava ErrCredenciais, veio %v", nome, err)
		}
	}
}

func TestLimiteLogin(t *testing.T) {
	c := novoCenario(t)
	c.contaComSenha(t, "ana@exemplo.com", "senha-forte-1")
	for i := 0; i < 5; i++ {
		if _, err := c.s.Entrar(c.ctx, "ana@exemplo.com", "errada-errada", "1.1.1.1"); !errors.Is(err, ErrCredenciais) {
			t.Fatalf("tentativa %d: %v", i+1, err)
		}
	}
	if _, err := c.s.Entrar(c.ctx, "ana@exemplo.com", "senha-forte-1", "1.1.1.1"); !errors.Is(err, ErrLimiteTentativas) {
		t.Fatalf("esperava ErrLimiteTentativas, veio %v", err)
	}
}

func TestRenovarRotaciona(t *testing.T) {
	c := novoCenario(t)
	c.contaComSenha(t, "ana@exemplo.com", "senha-forte-1")
	s1, err := c.s.Entrar(c.ctx, "ana@exemplo.com", "senha-forte-1", "1.1.1.1")
	if err != nil {
		t.Fatal(err)
	}
	s2, err := c.s.Renovar(c.ctx, s1.Renovacao)
	if err != nil {
		t.Fatal(err)
	}
	if s2.Renovacao == s1.Renovacao || s2.Acesso == s1.Acesso {
		t.Fatal("tokens deveriam mudar")
	}
	if _, err := c.s.Autenticar(c.ctx, s2.Acesso); err != nil {
		t.Fatal(err)
	}
	if _, err := c.s.Renovar(c.ctx, s1.Renovacao); !errors.Is(err, ErrSessaoInvalida) {
		t.Fatalf("reuso: esperava ErrSessaoInvalida, veio %v", err)
	}
	if _, err := c.s.Renovar(c.ctx, s2.Renovacao); !errors.Is(err, ErrSessaoInvalida) {
		t.Fatalf("família revogada: esperava ErrSessaoInvalida, veio %v", err)
	}
	if _, err := c.s.Autenticar(c.ctx, s2.Acesso); !errors.Is(err, ErrSessaoInvalida) {
		t.Fatalf("acesso da família revogada: esperava ErrSessaoInvalida, veio %v", err)
	}
}

func TestSair(t *testing.T) {
	c := novoCenario(t)
	c.contaComSenha(t, "ana@exemplo.com", "senha-forte-1")
	s, _ := c.s.Entrar(c.ctx, "ana@exemplo.com", "senha-forte-1", "1.1.1.1")
	if err := c.s.Sair(c.ctx, s.Renovacao); err != nil {
		t.Fatal(err)
	}
	if _, err := c.s.Autenticar(c.ctx, s.Acesso); !errors.Is(err, ErrSessaoInvalida) {
		t.Fatalf("esperava ErrSessaoInvalida, veio %v", err)
	}
}

func TestAcessoExpira(t *testing.T) {
	c := novoCenario(t)
	c.contaComSenha(t, "ana@exemplo.com", "senha-forte-1")
	s, err := c.s.Entrar(c.ctx, "ana@exemplo.com", "senha-forte-1", "1.1.1.1")
	if err != nil {
		t.Fatal(err)
	}
	if !s.AcessoExpira.Equal(c.agora.Add(15 * time.Minute)) {
		t.Fatalf("expiração inesperada: %v", s.AcessoExpira)
	}
	c.agora = c.agora.Add(16 * time.Minute)
	if _, err := c.s.Autenticar(c.ctx, s.Acesso); !errors.Is(err, ErrSessaoInvalida) {
		t.Fatalf("esperava ErrSessaoInvalida, veio %v", err)
	}
	if _, err := c.s.Renovar(c.ctx, s.Renovacao); err != nil {
		t.Fatalf("renovação ainda vale: %v", err)
	}
}

func TestEsqueciEmailDesconhecido(t *testing.T) {
	c := novoCenario(t)
	if err := c.s.EsqueciSenha(c.ctx, "ninguem@exemplo.com", "1.1.1.1"); err != nil {
		t.Fatal(err)
	}
	c.s.Aguardar()
	if len(c.falso.Enviadas) != 0 {
		t.Fatalf("não deveria enviar, enviou %d", len(c.falso.Enviadas))
	}
}

func TestEsqueciSenhaRedefine(t *testing.T) {
	c := novoCenario(t)
	c.contaComSenha(t, "ana@exemplo.com", "senha-forte-1")
	antiga, _ := c.s.Entrar(c.ctx, "ana@exemplo.com", "senha-forte-1", "1.1.1.1")
	if err := c.s.EsqueciSenha(c.ctx, "ana@exemplo.com", "1.1.1.1"); err != nil {
		t.Fatal(err)
	}
	c.s.Aguardar()
	m := c.falso.Enviadas[len(c.falso.Enviadas)-1]
	if m.Assunto != "Redefinição de senha do Dion" || !strings.Contains(m.Corpo, urlPublica+"/redefinir-senha?token=") ||
		!strings.HasSuffix(m.Corpo, "\n\nSe não foi você, ignore este e-mail.\n") {
		t.Fatalf("mensagem inesperada: %q", m.Assunto)
	}
	if err := c.s.DefinirSenha(c.ctx, tokenDoEmail(t, m), "senha-nova-22"); err != nil {
		t.Fatal(err)
	}
	if _, err := c.s.Autenticar(c.ctx, antiga.Acesso); !errors.Is(err, ErrSessaoInvalida) {
		t.Fatalf("sessões deveriam ser revogadas: %v", err)
	}
	if _, err := c.s.Entrar(c.ctx, "ana@exemplo.com", "senha-nova-22", "1.1.1.1"); err != nil {
		t.Fatal(err)
	}
}

func TestTrocarSenhaRevogaOutras(t *testing.T) {
	c := novoCenario(t)
	c.contaComSenha(t, "ana@exemplo.com", "senha-forte-1")
	outra, _ := c.s.Entrar(c.ctx, "ana@exemplo.com", "senha-forte-1", "1.1.1.1")
	atual, _ := c.s.Entrar(c.ctx, "ana@exemplo.com", "senha-forte-1", "2.2.2.2")
	id, err := c.s.Autenticar(c.ctx, atual.Acesso)
	if err != nil {
		t.Fatal(err)
	}
	if err := c.s.TrocarSenha(c.ctx, id, "errada-errada", "senha-nova-22"); !errors.Is(err, ErrCredenciais) {
		t.Fatalf("esperava ErrCredenciais, veio %v", err)
	}
	if err := c.s.TrocarSenha(c.ctx, id, "senha-forte-1", "curta"); !errors.Is(err, ErrSenhaFraca) {
		t.Fatalf("esperava ErrSenhaFraca, veio %v", err)
	}
	if err := c.s.TrocarSenha(ComAcessoAtual(c.ctx, atual.Acesso), id, "senha-forte-1", "senha-nova-22"); err != nil {
		t.Fatal(err)
	}
	if _, err := c.s.Autenticar(c.ctx, outra.Acesso); !errors.Is(err, ErrSessaoInvalida) {
		t.Fatalf("outra sessão deveria ser revogada: %v", err)
	}
	if _, err := c.s.Autenticar(c.ctx, atual.Acesso); err != nil {
		t.Fatalf("sessão atual deveria continuar: %v", err)
	}
	if _, err := c.s.Entrar(c.ctx, "ana@exemplo.com", "senha-nova-22", "3.3.3.3"); err != nil {
		t.Fatal(err)
	}
}

type remetenteFalho struct{}

func (remetenteFalho) Enviar(context.Context, email.Mensagem) error { return errors.New("smtp fora") }

func TestEsqueciFalhaEnvioDevolveNil(t *testing.T) {
	c := novoCenario(t)
	c.contaComSenha(t, "ana@exemplo.com", "senha-forte-1")
	c.s.remetente = remetenteFalho{}
	if err := c.s.EsqueciSenha(c.ctx, "ana@exemplo.com", "1.1.1.1"); err != nil {
		t.Fatalf("esperava nil, veio %v", err)
	}
	c.s.Aguardar()
}

func TestAcessoRotacionadoMorre(t *testing.T) {
	c := novoCenario(t)
	c.contaComSenha(t, "ana@exemplo.com", "senha-forte-1")
	s1, _ := c.s.Entrar(c.ctx, "ana@exemplo.com", "senha-forte-1", "1.1.1.1")
	if _, err := c.s.Renovar(c.ctx, s1.Renovacao); err != nil {
		t.Fatal(err)
	}
	if _, err := c.s.Autenticar(c.ctx, s1.Acesso); !errors.Is(err, ErrSessaoInvalida) {
		t.Fatalf("esperava ErrSessaoInvalida, veio %v", err)
	}
}

func TestTrocarSenhaInvalidaTokensPendentes(t *testing.T) {
	c := novoCenario(t)
	c.contaComSenha(t, "ana@exemplo.com", "senha-forte-1")
	sessao, err := c.s.Entrar(c.ctx, "ana@exemplo.com", "senha-forte-1", "1.1.1.1")
	if err != nil {
		t.Fatal(err)
	}
	id, err := c.s.Autenticar(c.ctx, sessao.Acesso)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := c.s.pool.Exec(c.ctx, `INSERT INTO tokens_senha (hash, usuario_id, finalidade, expira) VALUES ($1, $2, 'redefinir', $3)`,
		[]byte("pendente"), id, c.agora.Add(time.Hour)); err != nil {
		t.Fatal(err)
	}
	if err := c.s.TrocarSenha(c.ctx, id, "senha-forte-1", "senha-nova-22"); err != nil {
		t.Fatal(err)
	}
	var pendentes int
	if err := c.s.pool.QueryRow(c.ctx, `SELECT count(*) FROM tokens_senha WHERE usuario_id = $1 AND usado_em IS NULL`, id).Scan(&pendentes); err != nil {
		t.Fatal(err)
	}
	if pendentes != 0 {
		t.Fatalf("tokens pendentes = %d, esperava 0", pendentes)
	}
}
