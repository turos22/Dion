package cripto

import (
	"bytes"
	"testing"
)

func chave() []byte { return bytes.Repeat([]byte{7}, 32) }

func TestIdaEVolta(t *testing.T) {
	c, err := Novo(chave())
	if err != nil {
		t.Fatal(err)
	}
	a, err := c.Cifrar([]byte("segredo"))
	if err != nil {
		t.Fatal(err)
	}
	b, _ := c.Cifrar([]byte("segredo"))
	if bytes.Equal(a, b) || bytes.Contains(a, []byte("segredo")) {
		t.Fatal("cifrados deveriam diferir e não conter o texto")
	}
	p, err := c.Decifrar(a)
	if err != nil || string(p) != "segredo" {
		t.Fatalf("veio %q %v", p, err)
	}
}

func TestAdulterado(t *testing.T) {
	c, _ := Novo(chave())
	a, _ := c.Cifrar([]byte("segredo"))
	a[len(a)-1] ^= 1
	if _, err := c.Decifrar(a); err == nil {
		t.Fatal("esperava erro")
	}
	if _, err := c.Decifrar([]byte{1, 2}); err == nil {
		t.Fatal("esperava erro em entrada curta")
	}
}

func TestChaveInvalida(t *testing.T) {
	if _, err := Novo(make([]byte, 16)); err == nil {
		t.Fatal("esperava erro")
	}
}
