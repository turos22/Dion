package http

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	nethttp "net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/calendario"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/email"
	"github.com/turos22/Dion/servidor/internal/rotinas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
	"github.com/turos22/Dion/servidor/internal/testebanco"
	"github.com/turos22/Dion/servidor/internal/tokens"
)

const urlPublica = "https://dion.exemplo.com"

type cenario struct {
	t     *testing.T
	pool  *pgxpool.Pool
	s     *contas.Servico
	falso *email.Falso
	srv   *httptest.Server
}

func novoCenario(t *testing.T) *cenario {
	return novoCenarioCom(t, nil)
}

// novoCenarioCom deixa o teste ajustar as dependências (ex.: ligar a IA com um provedor falso).
func novoCenarioCom(t *testing.T, ajustar func(*Dependencias)) *cenario {
	t.Helper()
	c := &cenario{t: t, pool: testebanco.Novo(t), falso: &email.Falso{}}
	c.s = contas.NovoServico(c.pool, c.falso, urlPublica, time.Now)
	cad := cadastros.NovoRepositorio(c.pool)
	tar := tarefas.NovoServico(c.pool, cad, time.Now)
	d := Dependencias{Contas: c.s, Pool: c.pool, Cadastros: cad, Tarefas: tar,
		Calendario: calendario.NovaConsulta(c.pool, tar, time.Now), Rotinas: rotinas.NovoRepositorio(c.pool), Tokens: tokens.NovoRepositorio(c.pool, time.Now)}
	if ajustar != nil {
		ajustar(&d)
	}
	c.srv = httptest.NewServer(Montar(d))
	t.Cleanup(c.srv.Close)
	return c
}

func (c *cenario) chamar(metodo, caminho, token string, corpo any) (int, map[string]any) {
	c.t.Helper()
	st, b := c.chamarCru(metodo, caminho, token, "", corpo)
	var m map[string]any
	if len(b) > 0 {
		if err := json.Unmarshal(b, &m); err != nil {
			c.t.Fatalf("resposta não é JSON: %q", b)
		}
	}
	return st, m
}

func (c *cenario) chamarCru(metodo, caminho, token, chave string, corpo any) (int, []byte) {
	c.t.Helper()
	var leitor io.Reader
	if corpo != nil {
		b, err := json.Marshal(corpo)
		if err != nil {
			c.t.Fatal(err)
		}
		leitor = bytes.NewReader(b)
	}
	req, err := nethttp.NewRequest(metodo, c.srv.URL+"/api/v1"+caminho, leitor)
	if err != nil {
		c.t.Fatal(err)
	}
	if corpo != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	if chave != "" {
		req.Header.Set("Idempotency-Key", chave)
	}
	resp, err := nethttp.DefaultClient.Do(req)
	if err != nil {
		c.t.Fatal(err)
	}
	defer resp.Body.Close()
	b, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, b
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
	t.Fatal("link não encontrado")
	return ""
}

func (c *cenario) entrarComConta() string {
	c.t.Helper()
	return c.entrarComo("ana@exemplo.com")
}

func (c *cenario) entrarComo(endereco string) string {
	c.t.Helper()
	if _, err := c.s.CriarConta(context.Background(), "Ana", endereco); err != nil {
		c.t.Fatal(err)
	}
	c.s.Aguardar()
	tok := tokenDoEmail(c.t, c.falso.Enviadas[len(c.falso.Enviadas)-1])
	st, m := c.chamar("POST", "/auth/senha/definir", "", map[string]string{"token": tok, "senha": "senha-forte-1"})
	if st != 204 {
		c.t.Fatalf("definir: %d %v", st, m)
	}
	st, m = c.chamar("POST", "/auth/entrar", "", map[string]string{"email": endereco, "senha": "senha-forte-1"})
	if st != 200 {
		c.t.Fatalf("entrar: %d %v", st, m)
	}
	return m["acesso"].(string)
}

func TestSaudeSemAuth(t *testing.T) {
	c := novoCenario(t)
	if st, _ := c.chamar("GET", "/saude", "", nil); st != 200 {
		t.Fatalf("status %d", st)
	}
}

func TestRotaProtegidaSemToken(t *testing.T) {
	c := novoCenario(t)
	st, m := c.chamar("GET", "/eu", "", nil)
	if st != 401 || m["codigo"] != "nao_autenticado" {
		t.Fatalf("veio %d %v", st, m)
	}
	st, m = c.chamar("GET", "/eu", "token-falso", nil)
	if st != 401 || m["codigo"] != "nao_autenticado" {
		t.Fatalf("token falso: veio %d %v", st, m)
	}
}

func TestFluxoLogin(t *testing.T) {
	c := novoCenario(t)
	acesso := c.entrarComConta()
	st, m := c.chamar("GET", "/eu", acesso, nil)
	if st != 200 || m["tem_senha"] != true || m["google_vinculado"] != false || m["email"] != "ana@exemplo.com" || m["nome"] != "Ana" {
		t.Fatalf("eu: %d %v", st, m)
	}
	st, m = c.chamar("POST", "/auth/senha/trocar", acesso, map[string]string{"atual": "senha-forte-1", "nova": "senha-nova-22"})
	if st != 204 {
		t.Fatalf("trocar: %d %v", st, m)
	}
	if st, _ := c.chamar("GET", "/eu", acesso, nil); st != 200 {
		t.Fatalf("sessão atual deveria continuar após trocar senha: %d", st)
	}
}

func TestValidacaoNaBorda(t *testing.T) {
	c := novoCenario(t)
	st, m := c.chamar("POST", "/auth/entrar", "", map[string]string{"email": "  ", "senha": "x"})
	if st != 400 || m["codigo"] != "validacao" {
		t.Fatalf("veio %d %v", st, m)
	}
	req, _ := nethttp.NewRequest("POST", c.srv.URL+"/api/v1/auth/entrar", strings.NewReader("{"))
	resp, err := nethttp.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != 400 {
		t.Fatalf("JSON inválido: %d", resp.StatusCode)
	}
}

func TestGoogleSemVerificador(t *testing.T) {
	c := novoCenario(t)
	st, m := c.chamar("POST", "/auth/google", "", map[string]string{"id_token": "x"})
	if st != 403 || m["codigo"] != "conta_inexistente" {
		t.Fatalf("veio %d %v", st, m)
	}
}

func TestErroInternoNaoVaza(t *testing.T) {
	c := novoCenario(t)
	acesso := c.entrarComConta()
	c.pool.Close()
	st, m := c.chamar("GET", "/eu", acesso, nil)
	if st != 500 || m["codigo"] != "interno" {
		t.Fatalf("veio %d %v", st, m)
	}
	if msg, _ := m["mensagem"].(string); strings.Contains(strings.ToLower(msg), "closed") || strings.Contains(msg, "pool") {
		t.Fatalf("mensagem vazou: %q", msg)
	}
}

func TestLimite429(t *testing.T) {
	c := novoCenario(t)
	corpo := map[string]string{"email": "ninguem@exemplo.com", "senha": "errada-123"}
	for i := 0; i < 5; i++ {
		if st, m := c.chamar("POST", "/auth/entrar", "", corpo); st != 401 || m["codigo"] != "nao_autenticado" {
			t.Fatalf("tentativa %d: %d %v", i+1, st, m)
		}
	}
	st, m := c.chamar("POST", "/auth/entrar", "", corpo)
	if st != 429 || m["codigo"] != "limite_tentativas" {
		t.Fatalf("veio %d %v", st, m)
	}
}

func TestPreferenciasIdaEVolta(t *testing.T) {
	c := novoCenario(t)
	acesso := c.entrarComConta()
	st, m := c.chamar("PUT", "/preferencias", acesso, map[string]any{
		"fuso": "America/Manaus", "resumo_ativo": false, "resumo_horario": "06:45", "tema": "escuro",
	})
	if st != 200 {
		t.Fatalf("put: %d %v", st, m)
	}
	st, m = c.chamar("GET", "/preferencias", acesso, nil)
	if st != 200 || m["fuso"] != "America/Manaus" || m["resumo_horario"] != "06:45" || m["tema"] != "escuro" || m["resumo_ativo"] != false {
		t.Fatalf("get: %d %v", st, m)
	}
	st, m = c.chamar("PUT", "/preferencias", acesso, map[string]any{
		"fuso": "Lugar/Nenhum", "resumo_ativo": false, "resumo_horario": "06:45", "tema": "escuro",
	})
	if st != 400 || m["codigo"] != "validacao" {
		t.Fatalf("fuso inválido: %d %v", st, m)
	}
}

type googleFalso struct{}

func (googleFalso) Verificar(_ context.Context, idToken string) (contas.IdentidadeGoogle, error) {
	return contas.IdentidadeGoogle{Sub: "sub-" + idToken, Email: "ana@exemplo.com", EmailVerificado: true}, nil
}

func TestGoogleVinculaConta(t *testing.T) {
	c := novoCenario(t)
	c.srv.Config.Handler = Montar(Dependencias{Contas: c.s, Pool: c.pool, Google: googleFalso{}})
	if _, err := c.s.CriarConta(context.Background(), "Ana", "ana@exemplo.com"); err != nil {
		t.Fatal(err)
	}
	st, m := c.chamar("POST", "/auth/google", "", map[string]string{"id_token": "abc"})
	if st != 200 {
		t.Fatalf("google: %d %v", st, m)
	}
	st, m = c.chamar("GET", "/eu", m["acesso"].(string), nil)
	if st != 200 || m["google_vinculado"] != true || m["tem_senha"] != false {
		t.Fatalf("eu: %d %v", st, m)
	}
}
