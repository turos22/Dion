package contas

import (
	"errors"
	"strings"
	"testing"
)

func TestHashConfere(t *testing.T) {
	h1, err := GerarHash("senha-de-teste-1")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(h1, "$argon2id$v=19$m=65536,t=3,p=2$") {
		t.Fatalf("formato inesperado: %s", h1)
	}
	ok, err := ConferirSenha(h1, "senha-de-teste-1")
	if err != nil || !ok {
		t.Fatalf("esperava conferir: ok=%v err=%v", ok, err)
	}
	ok, err = ConferirSenha(h1, "outra")
	if err != nil || ok {
		t.Fatalf("não deveria conferir: ok=%v err=%v", ok, err)
	}
	h2, _ := GerarHash("senha-de-teste-1")
	if h1 == h2 {
		t.Fatal("hashes da mesma senha deveriam diferir")
	}
}

func TestHashMalformado(t *testing.T) {
	if _, err := ConferirSenha("lixo", "x"); err == nil {
		t.Fatal("esperava erro para hash malformado")
	}
}

func TestSenhaFraca(t *testing.T) {
	if err := ValidarSenhaNova("curta"); !errors.Is(err, ErrSenhaFraca) {
		t.Fatalf("esperava ErrSenhaFraca, veio %v", err)
	}
	if err := ValidarSenhaNova("dezcaracter"); err != nil {
		t.Fatal(err)
	}
}
