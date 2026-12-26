package http

import (
	"bytes"
	"context"
	"io"
	nethttp "net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/turos22/Dion/servidor/internal/agenda"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/calendario"
	"github.com/turos22/Dion/servidor/internal/config"
	"github.com/turos22/Dion/servidor/internal/rotinas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
	"golang.org/x/oauth2"
)

type agendaNula struct{}

func (agendaNula) CriarAgenda(context.Context, *oauth2.Token, string, string) (string, error) {
	return "ag", nil
}
func (agendaNula) SalvarEvento(context.Context, *oauth2.Token, string, agenda.Evento) error {
	return nil
}
func (agendaNula) ExcluirEvento(context.Context, *oauth2.Token, string, string) error { return nil }
func (agendaNula) Revogar(context.Context, *oauth2.Token) error                       { return nil }

func novoCenarioIntegracao(t *testing.T, configurada bool) *cenario {
	t.Helper()
	c := novoCenario(t)
	c.srv.Close()
	var cfg *config.GoogleAgenda
	if configurada {
		cfg = &config.GoogleAgenda{ClientID: "cid", ClientSecret: "cs", Chave: bytes.Repeat([]byte{2}, 32)}
	}
	integ := agenda.NovaIntegracao(c.pool, cfg, urlPublica, agendaNula{}, time.Now)
	cad := cadastros.NovoRepositorio(c.pool)
	tar := tarefas.NovoServico(c.pool, cad, time.Now)
	c.srv = httptest.NewServer(Montar(Dependencias{Contas: c.s, Pool: c.pool, Cadastros: cad, Tarefas: tar,
		Calendario: calendario.NovaConsulta(c.pool, tar, time.Now), Rotinas: rotinas.NovoRepositorio(c.pool), Integracao: integ}))
	t.Cleanup(c.srv.Close)
	return c
}

func (c *cenario) semSeguir(caminho string) (*nethttp.Response, string) {
	c.t.Helper()
	cli := nethttp.Client{CheckRedirect: func(*nethttp.Request, []*nethttp.Request) error { return nethttp.ErrUseLastResponse }}
	resp, err := cli.Get(c.srv.URL + "/api/v1" + caminho)
	if err != nil {
		c.t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp, string(b)
}

func TestIntegracaoConfigurada(t *testing.T) {
	c := novoCenarioIntegracao(t, true)
	a := c.entrarComConta()
	st, m := c.chamar("GET", "/integracoes/google", a, nil)
	if st != 200 || m["configurada"] != true || m["conectada"] != false || m["revogada"] != false {
		t.Fatalf("situação: %d %v", st, m)
	}
	st, m = c.chamar("POST", "/integracoes/google/conectar", a, map[string]any{"volta": urlPublica + "/configuracoes"})
	if st != 200 {
		t.Fatalf("conectar: %d %v", st, m)
	}
	u, _ := url.Parse(m["url"].(string))
	if u.Query().Get("scope") != agenda.EscopoAgenda {
		t.Fatalf("url: %v", m["url"])
	}
	st, _ = c.chamar("POST", "/integracoes/google/conectar", a, map[string]any{"volta": "https://mal.exemplo.com"})
	if st != 400 {
		t.Fatalf("volta inválida: %d", st)
	}
	estado := u.Query().Get("state")
	resp, _ := c.semSeguir("/integracoes/google/retorno?error=access_denied&state=" + url.QueryEscape(estado))
	if resp.StatusCode != 302 || resp.Header.Get("Location") != urlPublica+"/configuracoes?google=negado" {
		t.Fatalf("negado: %d %s", resp.StatusCode, resp.Header.Get("Location"))
	}
	resp, corpo := c.semSeguir("/integracoes/google/retorno?code=x&state=" + url.QueryEscape(estado))
	if resp.StatusCode != 400 || !strings.Contains(corpo, "Link expirado. Volte ao Dion e tente de novo.") ||
		!strings.HasPrefix(resp.Header.Get("Content-Type"), "text/html") {
		t.Fatalf("reuso: %d %s", resp.StatusCode, corpo)
	}
	if st, _ := c.chamar("DELETE", "/integracoes/google", a, nil); st != 204 {
		t.Fatalf("desconectar: %d", st)
	}
	if st, _ := c.chamar("GET", "/integracoes/google", "", nil); st != 401 {
		t.Fatalf("sem login: %d", st)
	}
}

func TestIntegracaoDesligada(t *testing.T) {
	c := novoCenarioIntegracao(t, false)
	a := c.entrarComConta()
	st, m := c.chamar("GET", "/integracoes/google", a, nil)
	if st != 200 || m["configurada"] != false {
		t.Fatalf("situação: %d %v", st, m)
	}
	st, m = c.chamar("POST", "/integracoes/google/conectar", a, map[string]any{"volta": "dion://integracoes"})
	if st != 503 || m["codigo"] != "integracao_nao_configurada" {
		t.Fatalf("conectar: %d %v", st, m)
	}
	resp, _ := c.semSeguir("/integracoes/google/retorno?code=x&state=y")
	if resp.StatusCode != 503 {
		t.Fatalf("retorno: %d", resp.StatusCode)
	}
}
