package main

import (
	"encoding/json"
	"errors"
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

type ConfigServico struct{ caminho string }

type arquivoConfig struct {
	URLServidor string `json:"url_servidor"`
}

// os.UserConfigDir: $XDG_CONFIG_HOME (ou ~/.config) no Linux, %AppData% no Windows.
func NovoConfigServico() (*ConfigServico, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return nil, err
	}
	return &ConfigServico{caminho: filepath.Join(base, "dion", "desktop.json")}, nil
}

func (c *ConfigServico) URLServidor() string {
	b, err := os.ReadFile(c.caminho)
	if err != nil {
		return ""
	}
	var a arquivoConfig
	if json.Unmarshal(b, &a) != nil {
		return ""
	}
	return a.URLServidor
}

func (c *ConfigServico) GravarURLServidor(u string) error {
	u = strings.TrimRight(strings.TrimSpace(u), "/")
	p, err := url.Parse(u)
	if err != nil || p.Host == "" {
		return errors.New("URL inválida")
	}
	if p.Scheme != "https" && !(p.Scheme == "http" && p.Hostname() == "localhost") {
		return errors.New("use https://, ou http://localhost")
	}
	b, err := json.Marshal(arquivoConfig{URLServidor: u})
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(c.caminho), 0o700); err != nil {
		return err
	}
	return os.WriteFile(c.caminho, b, 0o600)
}
