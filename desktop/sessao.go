package main

import (
	"errors"

	"github.com/zalando/go-keyring"
)

const (
	servicoChaveiro = "dion"
	usuarioChaveiro = "renovacao"
)

type chaveiro interface {
	Get(servico, usuario string) (string, error)
	Set(servico, usuario, senha string) error
	Delete(servico, usuario string) error
}

type chaveiroSO struct{}

func (chaveiroSO) Get(s, u string) (string, error) { return keyring.Get(s, u) }
func (chaveiroSO) Set(s, u, p string) error        { return keyring.Set(s, u, p) }
func (chaveiroSO) Delete(s, u string) error        { return keyring.Delete(s, u) }

type SessaoServico struct{ chaveiro chaveiro }

func NovaSessaoServico() *SessaoServico { return &SessaoServico{chaveiro: chaveiroSO{}} }

func (s *SessaoServico) LerRenovacao() (string, error) {
	v, err := s.chaveiro.Get(servicoChaveiro, usuarioChaveiro)
	if errors.Is(err, keyring.ErrNotFound) {
		return "", nil
	}
	return v, err
}

func (s *SessaoServico) GravarRenovacao(t string) error {
	return s.chaveiro.Set(servicoChaveiro, usuarioChaveiro, t)
}

func (s *SessaoServico) Limpar() error {
	err := s.chaveiro.Delete(servicoChaveiro, usuarioChaveiro)
	if errors.Is(err, keyring.ErrNotFound) {
		return nil
	}
	return err
}
