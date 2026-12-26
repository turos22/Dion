package agenda

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/turos22/Dion/servidor/internal/datas"
	"golang.org/x/oauth2"
)

type chamada struct {
	Metodo, Caminho string
	Corpo           map[string]any
}

type googleFalso struct {
	mu       sync.Mutex
	chamadas []chamada
	responde func(r *http.Request) (int, string)
	token    func() (int, string)
}

func (g *googleFalso) servidor(t *testing.T) (*httptest.Server, *oauth2.Config) {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/token" {
			st, corpo := 200, `{"access_token":"acesso","token_type":"Bearer","expires_in":3600}`
			if g.token != nil {
				st, corpo = g.token()
			}
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(st)
			_, _ = io.WriteString(w, corpo)
			return
		}
		var m map[string]any
		b, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(b, &m)
		g.mu.Lock()
		g.chamadas = append(g.chamadas, chamada{r.Method, r.URL.Path, m})
		g.mu.Unlock()
		st, corpo := 200, `{}`
		if g.responde != nil {
			st, corpo = g.responde(r)
		}
		w.WriteHeader(st)
		_, _ = io.WriteString(w, corpo)
	}))
	t.Cleanup(srv.Close)
	cfg := &oauth2.Config{ClientID: "id", ClientSecret: "s", Endpoint: oauth2.Endpoint{TokenURL: srv.URL + "/token"}}
	return srv, cfg
}

func tokenTeste() *oauth2.Token { return &oauth2.Token{RefreshToken: "r"} }

func TestCriarAgenda(t *testing.T) {
	g := &googleFalso{responde: func(*http.Request) (int, string) { return 200, `{"id":"ag1"}` }}
	srv, cfg := g.servidor(t)
	c := NovoClienteGoogle(cfg, srv.URL)
	id, err := c.CriarAgenda(context.Background(), tokenTeste(), "Dion", "America/Sao_Paulo")
	if err != nil || id != "ag1" {
		t.Fatalf("%q %v", id, err)
	}
	ch := g.chamadas[0]
	if ch.Metodo != "POST" || ch.Caminho != "/calendars" || ch.Corpo["summary"] != "Dion" || ch.Corpo["timeZone"] != "America/Sao_Paulo" {
		t.Fatalf("%+v", ch)
	}
}

func TestSalvarEventoDiaInteiro(t *testing.T) {
	g := &googleFalso{}
	srv, cfg := g.servidor(t)
	c := NovoClienteGoogle(cfg, srv.URL)
	min := 30
	e := Evento{ID: "abc", Titulo: "T", Descricao: "D", DiaInteiro: true,
		Data: datas.Data{Ano: 2026, Mes: 12, Dia: 31}, DataFim: datas.Data{Ano: 2026, Mes: 12, Dia: 31}, Fuso: "America/Sao_Paulo", LembreteMin: &min}
	if err := c.SalvarEvento(context.Background(), tokenTeste(), "ag1", e); err != nil {
		t.Fatal(err)
	}
	ch := g.chamadas[0]
	if ch.Metodo != "POST" || ch.Caminho != "/calendars/ag1/events" {
		t.Fatalf("%+v", ch)
	}
	j, _ := json.Marshal(ch.Corpo)
	s := string(j)
	for _, esperado := range []string{`"id":"abc"`, `"summary":"T"`, `"description":"D"`, `"start":{"date":"2026-12-31"}`, `"end":{"date":"2027-01-01"}`,
		`"reminders":{"overrides":[{"method":"popup","minutes":30}],"useDefault":false}`} {
		if !strings.Contains(s, esperado) {
			t.Fatalf("faltou %s em %s", esperado, s)
		}
	}
}

func TestSalvarEventoComHoraE409(t *testing.T) {
	g := &googleFalso{responde: func(r *http.Request) (int, string) {
		if r.Method == "POST" {
			return 409, `{}`
		}
		return 200, `{}`
	}}
	srv, cfg := g.servidor(t)
	c := NovoClienteGoogle(cfg, srv.URL)
	sp, _ := time.LoadLocation("America/Sao_Paulo")
	ini := time.Date(2026, 12, 10, 10, 0, 0, 0, sp)
	e := Evento{ID: "abc", Titulo: "T", Inicio: ini, Fim: ini.Add(time.Hour), Fuso: "America/Sao_Paulo"}
	if err := c.SalvarEvento(context.Background(), tokenTeste(), "ag1", e); err != nil {
		t.Fatal(err)
	}
	if len(g.chamadas) != 2 || g.chamadas[1].Metodo != "PUT" || g.chamadas[1].Caminho != "/calendars/ag1/events/abc" {
		t.Fatalf("%+v", g.chamadas)
	}
	j, _ := json.Marshal(g.chamadas[1].Corpo)
	s := string(j)
	for _, esperado := range []string{`"start":{"dateTime":"2026-12-10T10:00:00-03:00","timeZone":"America/Sao_Paulo"}`,
		`"end":{"dateTime":"2026-12-10T11:00:00-03:00","timeZone":"America/Sao_Paulo"}`, `"reminders":{"overrides":[],"useDefault":false}`} {
		if !strings.Contains(s, esperado) {
			t.Fatalf("faltou %s em %s", esperado, s)
		}
	}
}

func TestAgendaSumiu(t *testing.T) {
	g := &googleFalso{responde: func(*http.Request) (int, string) { return 404, `{}` }}
	srv, cfg := g.servidor(t)
	c := NovoClienteGoogle(cfg, srv.URL)
	e := Evento{ID: "abc", DiaInteiro: true, Data: datas.Data{Ano: 2026, Mes: 1, Dia: 1}, DataFim: datas.Data{Ano: 2026, Mes: 1, Dia: 1}}
	if err := c.SalvarEvento(context.Background(), tokenTeste(), "ag1", e); !errors.Is(err, ErrAgendaSumiu) {
		t.Fatalf("veio %v", err)
	}
	if err := c.ExcluirEvento(context.Background(), tokenTeste(), "ag1", "abc"); err != nil {
		t.Fatalf("delete 404: %v", err)
	}
	if g.chamadas[len(g.chamadas)-1].Metodo != "DELETE" || g.chamadas[len(g.chamadas)-1].Caminho != "/calendars/ag1/events/abc" {
		t.Fatalf("%+v", g.chamadas)
	}
}

func TestExcluir410(t *testing.T) {
	g := &googleFalso{responde: func(*http.Request) (int, string) { return 410, `{}` }}
	srv, cfg := g.servidor(t)
	if err := NovoClienteGoogle(cfg, srv.URL).ExcluirEvento(context.Background(), tokenTeste(), "ag1", "abc"); err != nil {
		t.Fatal(err)
	}
}

func TestAcessoRevogado(t *testing.T) {
	g := &googleFalso{token: func() (int, string) {
		return 400, `{"error":"invalid_grant","error_description":"Token has been expired or revoked."}`
	}}
	srv, cfg := g.servidor(t)
	_, err := NovoClienteGoogle(cfg, srv.URL).CriarAgenda(context.Background(), tokenTeste(), "Dion", "UTC")
	if !errors.Is(err, ErrAcessoRevogado) {
		t.Fatalf("veio %v", err)
	}
	g2 := &googleFalso{responde: func(*http.Request) (int, string) { return 401, `{}` }}
	srv2, cfg2 := g2.servidor(t)
	_, err = NovoClienteGoogle(cfg2, srv2.URL).CriarAgenda(context.Background(), tokenTeste(), "Dion", "UTC")
	if !errors.Is(err, ErrAcessoRevogado) {
		t.Fatalf("401: veio %v", err)
	}
}

func TestErroGenericoNaoVazaToken(t *testing.T) {
	g := &googleFalso{responde: func(*http.Request) (int, string) { return 500, `{}` }}
	srv, cfg := g.servidor(t)
	_, err := NovoClienteGoogle(cfg, srv.URL).CriarAgenda(context.Background(), tokenTeste(), "Dion", "UTC")
	if err == nil || errors.Is(err, ErrAcessoRevogado) || strings.Contains(err.Error(), "acesso") {
		t.Fatalf("veio %v", err)
	}
}

func TestRevogar(t *testing.T) {
	g := &googleFalso{}
	srv, cfg := g.servidor(t)
	c := NovoClienteGoogle(cfg, srv.URL).(*clienteGoogle)
	c.urlRevogar = srv.URL + "/revoke"
	if err := c.Revogar(context.Background(), tokenTeste()); err != nil {
		t.Fatal(err)
	}
	if g.chamadas[0].Metodo != "POST" || g.chamadas[0].Caminho != "/revoke" {
		t.Fatalf("%+v", g.chamadas)
	}
}

func TestErroDoGoogleIncluiMotivo(t *testing.T) {
	g := &googleFalso{responde: func(*http.Request) (int, string) {
		return 403, `{"error":{"code":403,"message":"The caller does not have permission","errors":[{"reason":"forbidden"}]}}`
	}}
	srv, cfg := g.servidor(t)
	_, err := NovoClienteGoogle(cfg, srv.URL).CriarAgenda(context.Background(), tokenTeste(), "Dion", "UTC")
	if err == nil {
		t.Fatal("esperava erro")
	}
	msg := err.Error()
	for _, trecho := range []string{"403", "The caller does not have permission", "forbidden"} {
		if !strings.Contains(msg, trecho) {
			t.Fatalf("erro sem %q: %s", trecho, msg)
		}
	}
	if status(err) != 403 {
		t.Fatalf("status %d", status(err))
	}
}

func TestErroDoGoogleTruncaMotivo(t *testing.T) {
	longa := strings.Repeat("x", 500)
	g := &googleFalso{responde: func(*http.Request) (int, string) { return 400, `{"error":{"message":"` + longa + `"}}` }}
	srv, cfg := g.servidor(t)
	_, err := NovoClienteGoogle(cfg, srv.URL).CriarAgenda(context.Background(), tokenTeste(), "Dion", "UTC")
	if err == nil || strings.Contains(err.Error(), strings.Repeat("x", 201)) || !strings.Contains(err.Error(), strings.Repeat("x", 100)) {
		t.Fatalf("veio %v", err)
	}
	if strings.Contains(err.Error(), "acesso") {
		t.Fatalf("vazou token: %v", err)
	}
}
