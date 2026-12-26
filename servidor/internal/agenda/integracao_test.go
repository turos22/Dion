package agenda

import (
	"bytes"
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/config"
	"github.com/turos22/Dion/servidor/internal/testebanco"
	"golang.org/x/oauth2"
)

const urlPublicaTeste = "https://dion.exemplo.com"

type clienteFalso struct {
	mu         sync.Mutex
	agendas    []string
	salvos     []Evento
	excluidos  []string
	revogados  int
	errSalvar  func(Evento) error
	errExcluir error
	errCriar   error
	errRevogar error
	tokens     []string
}

func (f *clienteFalso) CriarAgenda(_ context.Context, tok *oauth2.Token, nome, fuso string) (string, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.errCriar != nil {
		return "", f.errCriar
	}
	f.tokens = append(f.tokens, tok.RefreshToken)
	f.agendas = append(f.agendas, nome+"|"+fuso)
	return "agenda-" + string(rune('0'+len(f.agendas))), nil
}

func (f *clienteFalso) SalvarEvento(_ context.Context, tok *oauth2.Token, agendaID string, e Evento) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.errSalvar != nil {
		if err := f.errSalvar(e); err != nil {
			return err
		}
	}
	f.salvos = append(f.salvos, e)
	return nil
}

func (f *clienteFalso) ExcluirEvento(_ context.Context, tok *oauth2.Token, agendaID, eventoID string) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	if f.errExcluir != nil {
		return f.errExcluir
	}
	f.excluidos = append(f.excluidos, eventoID)
	return nil
}

func (f *clienteFalso) Revogar(context.Context, *oauth2.Token) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.revogados++
	return f.errRevogar
}

type ambienteInteg struct {
	pool    *pgxpool.Pool
	integ   *Integracao
	cliente *clienteFalso
	u       uuid.UUID
	agora   *time.Time
	cutucou []uuid.UUID
}

func novoUsuario(t *testing.T, pool *pgxpool.Pool, email string) uuid.UUID {
	t.Helper()
	var u uuid.UUID
	if err := pool.QueryRow(context.Background(),
		`INSERT INTO usuarios (nome, email, fuso) VALUES ('U', $1, 'America/Sao_Paulo') RETURNING id`, email).Scan(&u); err != nil {
		t.Fatal(err)
	}
	return u
}

func novoAmbienteInteg(t *testing.T) *ambienteInteg {
	t.Helper()
	pool := testebanco.Novo(t)
	agora := time.Date(2026, 12, 26, 12, 0, 0, 0, time.UTC)
	a := &ambienteInteg{pool: pool, cliente: &clienteFalso{}, agora: &agora}
	a.u = novoUsuario(t, pool, "u@exemplo.com")
	tokenSrv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		w.Header().Set("Content-Type", "application/json")
		if r.Form.Get("code") != "codigo-bom" {
			w.WriteHeader(400)
			_, _ = w.Write([]byte(`{"error":"invalid_grant"}`))
			return
		}
		_, _ = w.Write([]byte(`{"access_token":"acesso","refresh_token":"refresco-secreto","token_type":"Bearer","expires_in":3600}`))
	}))
	t.Cleanup(tokenSrv.Close)
	cfg := &config.GoogleAgenda{ClientID: "cid", ClientSecret: "cs", Chave: bytes.Repeat([]byte{1}, 32)}
	a.integ = NovaIntegracao(pool, cfg, urlPublicaTeste, a.cliente, func() time.Time { return *a.agora })
	a.integ.oauth.Endpoint.TokenURL = tokenSrv.URL
	a.integ.AoConectar(func(u uuid.UUID) { a.cutucou = append(a.cutucou, u) })
	return a
}

func estadoDe(t *testing.T, bruta string) string {
	t.Helper()
	u, err := url.Parse(bruta)
	if err != nil {
		t.Fatal(err)
	}
	return u.Query().Get("state")
}

func TestURLAutorizacao(t *testing.T) {
	a := novoAmbienteInteg(t)
	bruta, err := a.integ.URLAutorizacao(context.Background(), a.u, urlPublicaTeste+"/configuracoes")
	if err != nil {
		t.Fatal(err)
	}
	u, _ := url.Parse(bruta)
	q := u.Query()
	if q.Get("scope") != "https://www.googleapis.com/auth/calendar.app.created" || q.Get("access_type") != "offline" ||
		q.Get("prompt") != "consent" || q.Get("redirect_uri") != urlPublicaTeste+"/api/v1/integracoes/google/retorno" ||
		q.Get("client_id") != "cid" || len(q.Get("state")) < 40 {
		t.Fatalf("url: %s", bruta)
	}
	if _, err := a.integ.URLAutorizacao(context.Background(), a.u, "dion://integracoes"); err != nil {
		t.Fatal(err)
	}
	for _, v := range []string{"https://mal.exemplo.com/configuracoes", urlPublicaTeste + "/outra", ""} {
		if _, err := a.integ.URLAutorizacao(context.Background(), a.u, v); !errors.Is(err, ErrVoltaInvalida) {
			t.Fatalf("%q: %v", v, err)
		}
	}
}

func TestRetornoGravaEEstadoUnico(t *testing.T) {
	a := novoAmbienteInteg(t)
	ctx := context.Background()
	if _, err := a.pool.Exec(ctx, `INSERT INTO google_eventos (usuario_id, evento_id, hash, data) VALUES ($1, 'velho', 'h', '2026-12-26')`, a.u); err != nil {
		t.Fatal(err)
	}
	bruta, _ := a.integ.URLAutorizacao(ctx, a.u, "dion://integracoes")
	est := estadoDe(t, bruta)
	volta, err := a.integ.Retorno(ctx, "codigo-bom", est)
	if err != nil || volta != "dion://integracoes" {
		t.Fatalf("%q %v", volta, err)
	}
	var cifrado []byte
	var agenda, estado string
	if err := a.pool.QueryRow(ctx, `SELECT token_cifrado, agenda_id, estado FROM integracoes_google WHERE usuario_id = $1`, a.u).
		Scan(&cifrado, &agenda, &estado); err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(cifrado, []byte("refresco-secreto")) || agenda != "agenda-1" || estado != "ativa" {
		t.Fatalf("gravação: %q %q", agenda, estado)
	}
	if a.cliente.agendas[0] != "Dion|America/Sao_Paulo" || a.cliente.tokens[0] != "refresco-secreto" {
		t.Fatalf("agenda: %v", a.cliente.agendas)
	}
	tok, ag, err := a.integ.credenciais(ctx, a.u)
	if err != nil || tok.RefreshToken != "refresco-secreto" || ag != "agenda-1" {
		t.Fatalf("credenciais: %v", err)
	}
	var n int
	_ = a.pool.QueryRow(ctx, `SELECT count(*) FROM google_eventos WHERE usuario_id = $1`, a.u).Scan(&n)
	if n != 0 || len(a.cutucou) != 1 || a.cutucou[0] != a.u {
		t.Fatalf("eventos=%d cutucou=%v", n, a.cutucou)
	}
	if _, err := a.integ.Retorno(ctx, "codigo-bom", est); !errors.Is(err, ErrEstadoInvalido) {
		t.Fatalf("reuso: %v", err)
	}
	s, err := a.integ.Situacao(ctx, a.u)
	if err != nil || !s.Configurada || !s.Conectada || s.Revogada {
		t.Fatalf("situação: %+v %v", s, err)
	}
}

func TestRetornoEstadoExpiradoOuDesconhecido(t *testing.T) {
	a := novoAmbienteInteg(t)
	ctx := context.Background()
	bruta, _ := a.integ.URLAutorizacao(ctx, a.u, "dion://integracoes")
	*a.agora = a.agora.Add(11 * time.Minute)
	if _, err := a.integ.Retorno(ctx, "codigo-bom", estadoDe(t, bruta)); !errors.Is(err, ErrEstadoInvalido) {
		t.Fatalf("expirado: %v", err)
	}
	if _, err := a.integ.Retorno(ctx, "codigo-bom", "inventado"); !errors.Is(err, ErrEstadoInvalido) {
		t.Fatalf("desconhecido: %v", err)
	}
	var n int
	_ = a.pool.QueryRow(ctx, `SELECT count(*) FROM integracoes_google`).Scan(&n)
	if n != 0 || len(a.cliente.agendas) != 0 {
		t.Fatal("nada deveria ser gravado")
	}
}

func TestCancelarConsomeEstado(t *testing.T) {
	a := novoAmbienteInteg(t)
	ctx := context.Background()
	bruta, _ := a.integ.URLAutorizacao(ctx, a.u, urlPublicaTeste+"/configuracoes")
	volta, err := a.integ.Cancelar(ctx, estadoDe(t, bruta))
	if err != nil || volta != urlPublicaTeste+"/configuracoes" {
		t.Fatalf("%q %v", volta, err)
	}
	if _, err := a.integ.Retorno(ctx, "codigo-bom", estadoDe(t, bruta)); !errors.Is(err, ErrEstadoInvalido) {
		t.Fatalf("%v", err)
	}
}

func TestRetornoCodigoRuimNaoGrava(t *testing.T) {
	a := novoAmbienteInteg(t)
	ctx := context.Background()
	bruta, _ := a.integ.URLAutorizacao(ctx, a.u, "dion://integracoes")
	_, err := a.integ.Retorno(ctx, "codigo-ruim", estadoDe(t, bruta))
	if err == nil || errors.Is(err, ErrEstadoInvalido) || strings.Contains(err.Error(), "codigo-ruim") {
		t.Fatalf("veio %v", err)
	}
}

func conectar(t *testing.T, a *ambienteInteg) {
	t.Helper()
	ctx := context.Background()
	bruta, _ := a.integ.URLAutorizacao(ctx, a.u, "dion://integracoes")
	if _, err := a.integ.Retorno(ctx, "codigo-bom", estadoDe(t, bruta)); err != nil {
		t.Fatal(err)
	}
}

func TestDesconectar(t *testing.T) {
	a := novoAmbienteInteg(t)
	ctx := context.Background()
	conectar(t, a)
	_, _ = a.pool.Exec(ctx, `INSERT INTO google_eventos (usuario_id, evento_id, hash, data) VALUES ($1, 'e', 'h', '2026-12-26')`, a.u)
	a.cliente.errRevogar = errors.New("falhou")
	if err := a.integ.Desconectar(ctx, a.u); err != nil {
		t.Fatal(err)
	}
	var n int
	_ = a.pool.QueryRow(ctx, `SELECT (SELECT count(*) FROM integracoes_google) + (SELECT count(*) FROM google_eventos)`).Scan(&n)
	if n != 0 || a.cliente.revogados != 1 {
		t.Fatalf("restou %d, revogados %d", n, a.cliente.revogados)
	}
	s, _ := a.integ.Situacao(ctx, a.u)
	if s.Conectada || s.Revogada || !s.Configurada {
		t.Fatalf("%+v", s)
	}
}

func TestDesligada(t *testing.T) {
	pool := testebanco.Novo(t)
	u := novoUsuario(t, pool, "x@exemplo.com")
	i := NovaIntegracao(pool, nil, urlPublicaTeste, nil, time.Now)
	s, err := i.Situacao(context.Background(), u)
	if err != nil || s.Configurada {
		t.Fatalf("%+v %v", s, err)
	}
	if _, err := i.URLAutorizacao(context.Background(), u, "dion://integracoes"); !errors.Is(err, ErrNaoConfigurada) {
		t.Fatal(err)
	}
	if _, err := i.Retorno(context.Background(), "c", "e"); !errors.Is(err, ErrNaoConfigurada) {
		t.Fatal(err)
	}
}
