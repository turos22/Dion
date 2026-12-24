package main

import (
	"testing"

	"github.com/zalando/go-keyring"
)

type chaveiroFalso struct{ dados map[string]string }

func (c *chaveiroFalso) Get(s, u string) (string, error) {
	v, ok := c.dados[s+"/"+u]
	if !ok {
		return "", keyring.ErrNotFound
	}
	return v, nil
}
func (c *chaveiroFalso) Set(s, u, p string) error { c.dados[s+"/"+u] = p; return nil }
func (c *chaveiroFalso) Delete(s, u string) error {
	if _, ok := c.dados[s+"/"+u]; !ok {
		return keyring.ErrNotFound
	}
	delete(c.dados, s+"/"+u)
	return nil
}

func TestSessaoChaveiro(t *testing.T) {
	falso := &chaveiroFalso{dados: map[string]string{}}
	s := &SessaoServico{chaveiro: falso}
	if err := s.Limpar(); err != nil {
		t.Fatalf("Limpar sem nada: %v", err)
	}
	if v, err := s.LerRenovacao(); err != nil || v != "" {
		t.Fatalf("ler vazio: %q %v", v, err)
	}
	if err := s.GravarRenovacao("tok"); err != nil {
		t.Fatal(err)
	}
	if falso.dados["dion/renovacao"] != "tok" {
		t.Fatalf("serviço/usuário errados: %v", falso.dados)
	}
	if v, err := s.LerRenovacao(); err != nil || v != "tok" {
		t.Fatalf("ler: %q %v", v, err)
	}
	if err := s.Limpar(); err != nil {
		t.Fatal(err)
	}
	if v, _ := s.LerRenovacao(); v != "" {
		t.Fatalf("após limpar: %q", v)
	}
}
