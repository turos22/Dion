package config

import (
	"encoding/hex"
	"fmt"
	"net/url"
	"strconv"
	"strings"
)

type Config struct {
	BancoURL, Endereco, URLPublica string
	SMTPHost                       string
	SMTPPorta                      int
	SMTPUsuario, SMTPSenha, SMTPDe string
	GoogleClientIDs                []string
	AtrasDeProxy                   bool
	OrigensPermitidas              []string
	WebDir                         string
	GoogleAgenda                   *GoogleAgenda
	// IA é nil sem ANTHROPIC_API_KEY: Chat e Sugerir ficam desligados (503).
	IA *IA
}

type IA struct {
	Chave   string
	TetoUSD float64
	Esforco string
}

type GoogleAgenda struct {
	ClientID, ClientSecret string
	Chave                  []byte
}

func Carregar(getenv func(string) string) (Config, error) {
	c := Config{
		BancoURL:    getenv("DION_BANCO_URL"),
		Endereco:    getenv("DION_ENDERECO"),
		URLPublica:  getenv("DION_URL_PUBLICA"),
		SMTPHost:    getenv("DION_SMTP_HOST"),
		SMTPUsuario: getenv("DION_SMTP_USUARIO"),
		SMTPSenha:   getenv("DION_SMTP_SENHA"),
		SMTPDe:      getenv("DION_SMTP_DE"),
		SMTPPorta:   587,
	}
	if c.BancoURL == "" {
		return Config{}, fmt.Errorf("variável DION_BANCO_URL é obrigatória")
	}
	if c.Endereco == "" {
		c.Endereco = ":8080"
	}
	if c.URLPublica == "" {
		return Config{}, fmt.Errorf("variável DION_URL_PUBLICA é obrigatória")
	}
	if !urlPublicaValida(c.URLPublica) {
		return Config{}, fmt.Errorf("variável DION_URL_PUBLICA deve começar com https:// (ou http://localhost)")
	}
	if p := getenv("DION_SMTP_PORTA"); p != "" {
		n, err := strconv.Atoi(p)
		if err != nil || n <= 0 || n > 65535 {
			return Config{}, fmt.Errorf("variável DION_SMTP_PORTA deve ser uma porta válida")
		}
		c.SMTPPorta = n
	}
	for _, id := range strings.Split(getenv("DION_GOOGLE_CLIENT_IDS"), ",") {
		if id = strings.TrimSpace(id); id != "" {
			c.GoogleClientIDs = append(c.GoogleClientIDs, id)
		}
	}
	for _, o := range strings.Split(getenv("DION_ORIGENS_PERMITIDAS"), ",") {
		if o = strings.TrimSpace(o); o == "" {
			continue
		}
		if !origemValida(o) {
			return Config{}, fmt.Errorf("variável DION_ORIGENS_PERMITIDAS deve conter origens no formato esquema://host[:porta]")
		}
		c.OrigensPermitidas = append(c.OrigensPermitidas, o)
	}
	c.WebDir = getenv("DION_WEB_DIR")
	c.AtrasDeProxy = getenv("DION_ATRAS_DE_PROXY") == "1"
	id, segredo, chaveHex := getenv("DION_GOOGLE_AGENDA_CLIENT_ID"), getenv("DION_GOOGLE_AGENDA_CLIENT_SECRET"), getenv("DION_CHAVE_CRIPTO")
	if chaveHex != "" {
		chave, err := hex.DecodeString(chaveHex)
		if err != nil || len(chave) != 32 {
			return Config{}, fmt.Errorf("DION_CHAVE_CRIPTO deve ter 64 caracteres hexadecimais")
		}
		if id != "" && segredo != "" {
			c.GoogleAgenda = &GoogleAgenda{ClientID: id, ClientSecret: segredo, Chave: chave}
		}
	}
	if chave := getenv("ANTHROPIC_API_KEY"); chave != "" {
		ia := &IA{Chave: chave, TetoUSD: 10, Esforco: "low"}
		if v := getenv("DION_IA_TETO_USD"); v != "" {
			n, err := strconv.ParseFloat(v, 64)
			if err != nil || n <= 0 {
				return Config{}, fmt.Errorf("variável DION_IA_TETO_USD deve ser um valor positivo em dólares")
			}
			ia.TetoUSD = n
		}
		if v := getenv("DION_IA_ESFORCO"); v != "" {
			switch v {
			case "low", "medium", "high", "xhigh", "max":
				ia.Esforco = v
			default:
				return Config{}, fmt.Errorf("variável DION_IA_ESFORCO deve ser low, medium, high, xhigh ou max")
			}
		}
		c.IA = ia
	}
	return c, nil
}

func urlPublicaValida(bruta string) bool {
	u, err := url.Parse(bruta)
	if err != nil || u.Host == "" || u.User != nil {
		return false
	}
	if u.Scheme == "https" {
		return true
	}
	switch u.Hostname() {
	case "localhost", "127.0.0.1", "::1":
		return u.Scheme == "http"
	}
	return false
}

func origemValida(o string) bool {
	u, err := url.Parse(o)
	if err != nil || u.Scheme == "" || u.Host == "" || u.User != nil {
		return false
	}
	return u.Path == "" && u.RawQuery == "" && u.Fragment == "" && !strings.HasSuffix(o, "/")
}
