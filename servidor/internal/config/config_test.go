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
