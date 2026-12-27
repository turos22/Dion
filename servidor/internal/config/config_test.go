package config

import (
	"reflect"
	"strings"
	"testing"
)

func env(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func TestConfigObrigatorias(t *testing.T) {
	_, err := Carregar(env(map[string]string{"DION_URL_PUBLICA": "https://dion.exemplo.com"}))
	if err == nil || !strings.Contains(err.Error(), "DION_BANCO_URL") {
		t.Fatalf("esperava erro citando DION_BANCO_URL, veio %v", err)
	}
}

func TestConfigNaoVazaSegredo(t *testing.T) {
	_, err := Carregar(env(map[string]string{
		"DION_BANCO_URL":   "postgres://x",
		"DION_URL_PUBLICA": "http://inseguro.exemplo.com",
		"DION_SMTP_SENHA":  "segredo-de-teste",
	}))
	if err == nil {
		t.Fatal("esperava erro")
	}
	if strings.Contains(err.Error(), "segredo-de-teste") || strings.Contains(err.Error(), "inseguro.exemplo.com") {
		t.Fatalf("erro vaza valor: %v", err)
	}
	if !strings.Contains(err.Error(), "DION_URL_PUBLICA") {
		t.Fatalf("erro deveria citar a variável: %v", err)
	}
}

func TestConfigGoogleIDs(t *testing.T) {
	c, err := Carregar(env(map[string]string{
		"DION_BANCO_URL":         "postgres://x",
		"DION_URL_PUBLICA":       "http://localhost:8080",
		"DION_GOOGLE_CLIENT_IDS": "a, b",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(c.GoogleClientIDs, []string{"a", "b"}) {
		t.Fatalf("veio %v", c.GoogleClientIDs)
	}
	if c.Endereco != ":8080" || c.SMTPPorta != 587 {
		t.Fatalf("padrões errados: %+v", c)
	}
}

func TestConfigPortaInvalida(t *testing.T) {
	_, err := Carregar(env(map[string]string{
		"DION_BANCO_URL": "postgres://x", "DION_URL_PUBLICA": "https://a.com", "DION_SMTP_PORTA": "abc",
	}))
	if err == nil || !strings.Contains(err.Error(), "DION_SMTP_PORTA") {
		t.Fatalf("veio %v", err)
	}
}

func TestConfigURLLocalhostExata(t *testing.T) {
	for _, u := range []string{"http://localhost.evil.com", "http://localhost@host.com", "http://localhostx:8080"} {
		_, err := Carregar(env(map[string]string{"DION_BANCO_URL": "postgres://x", "DION_URL_PUBLICA": u}))
		if err == nil {
			t.Errorf("%q deveria ser rejeitada", u)
		}
	}
	for _, u := range []string{"http://localhost:8080", "http://127.0.0.1:9", "http://[::1]:8080", "https://a.com"} {
		if _, err := Carregar(env(map[string]string{"DION_BANCO_URL": "postgres://x", "DION_URL_PUBLICA": u})); err != nil {
			t.Errorf("%q deveria ser aceita: %v", u, err)
		}
	}
}

func TestConfigOrigens(t *testing.T) {
	base := map[string]string{"DION_BANCO_URL": "postgres://x", "DION_URL_PUBLICA": "https://d.exemplo.com"}
	base["DION_ORIGENS_PERMITIDAS"] = "https://a.com, wails://localhost"
	c, err := Carregar(env(base))
	if err != nil || !reflect.DeepEqual(c.OrigensPermitidas, []string{"https://a.com", "wails://localhost"}) {
		t.Fatalf("%v %v", c.OrigensPermitidas, err)
	}
	base["DION_ORIGENS_PERMITIDAS"] = "https://a.com/x"
	_, err = Carregar(env(base))
	if err == nil || !strings.Contains(err.Error(), "DION_ORIGENS_PERMITIDAS") || strings.Contains(err.Error(), "a.com") {
		t.Fatalf("erro inesperado: %v", err)
	}
}

func baseGoogleAgenda() map[string]string {
	return map[string]string{
		"DION_BANCO_URL":                   "postgres://x",
		"DION_URL_PUBLICA":                 "https://a.com",
		"DION_GOOGLE_AGENDA_CLIENT_ID":     "id",
		"DION_GOOGLE_AGENDA_CLIENT_SECRET": "segredo",
		"DION_CHAVE_CRIPTO":                strings.Repeat("ab", 32),
	}
}

func TestConfigGoogleAgendaCompleta(t *testing.T) {
	c, err := Carregar(env(baseGoogleAgenda()))
	if err != nil {
		t.Fatal(err)
	}
	g := c.GoogleAgenda
	if g == nil || g.ClientID != "id" || g.ClientSecret != "segredo" || len(g.Chave) != 32 || g.Chave[0] != 0xab {
		t.Fatalf("veio %+v", g)
	}
}

func TestConfigGoogleAgendaIncompleta(t *testing.T) {
	for _, faltando := range []string{"DION_GOOGLE_AGENDA_CLIENT_ID", "DION_GOOGLE_AGENDA_CLIENT_SECRET", "DION_CHAVE_CRIPTO"} {
		m := baseGoogleAgenda()
		delete(m, faltando)
		c, err := Carregar(env(m))
		if err != nil {
			t.Fatalf("%s: %v", faltando, err)
		}
		if c.GoogleAgenda != nil {
			t.Fatalf("%s faltando: esperava nil", faltando)
		}
	}
}

func TestConfigChaveCriptoInvalida(t *testing.T) {
	for _, chave := range []string{"abc", strings.Repeat("zz", 32), strings.Repeat("ab", 33)} {
		m := baseGoogleAgenda()
		m["DION_CHAVE_CRIPTO"] = chave
		_, err := Carregar(env(m))
		if err == nil || !strings.Contains(err.Error(), "DION_CHAVE_CRIPTO deve ter 64 caracteres hexadecimais") {
			t.Fatalf("%q: veio %v", chave, err)
		}
	}
}

func TestConfigIA(t *testing.T) {
	base := map[string]string{"DION_BANCO_URL": "postgres://x", "DION_URL_PUBLICA": "https://dion.exemplo.com"}
	c, err := Carregar(env(base))
	if err != nil || c.IA != nil {
		t.Fatalf("sem chave a IA fica desligada: %+v %v", c.IA, err)
	}
	base["ANTHROPIC_API_KEY"] = "chave-de-teste"
	c, err = Carregar(env(base))
	if err != nil || c.IA == nil || c.IA.Chave != "chave-de-teste" || c.IA.TetoUSD != 10 || c.IA.Esforco != "low" {
		t.Fatalf("padrões: %+v %v", c.IA, err)
	}
	base["DION_IA_TETO_USD"] = "2.5"
	base["DION_IA_ESFORCO"] = "medium"
	if c, err = Carregar(env(base)); err != nil || c.IA.TetoUSD != 2.5 || c.IA.Esforco != "medium" {
		t.Fatalf("ajustes: %+v %v", c.IA, err)
	}
	for k, v := range map[string]string{"DION_IA_TETO_USD": "-1", "DION_IA_ESFORCO": "turbo"} {
		ruim := map[string]string{}
		for a, b := range base {
			ruim[a] = b
		}
		ruim[k] = v
		if _, err := Carregar(env(ruim)); err == nil || !strings.Contains(err.Error(), k) || strings.Contains(err.Error(), "chave-de-teste") {
			t.Fatalf("%s=%s: %v", k, v, err)
		}
	}
}
