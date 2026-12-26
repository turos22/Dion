package cripto

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"errors"
)

type Cifra struct{ aead cipher.AEAD }

func Novo(chave []byte) (*Cifra, error) {
	if len(chave) != 32 {
		return nil, errors.New("chave de cifra deve ter 32 bytes")
	}
	bloco, err := aes.NewCipher(chave)
	if err != nil {
		return nil, err
	}
	aead, err := cipher.NewGCM(bloco)
	if err != nil {
		return nil, err
	}
	return &Cifra{aead: aead}, nil
}

func (c *Cifra) Cifrar(texto []byte) ([]byte, error) {
	nonce := make([]byte, c.aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return nil, err
	}
	return c.aead.Seal(nonce, nonce, texto, nil), nil
}

func (c *Cifra) Decifrar(cifrado []byte) ([]byte, error) {
	n := c.aead.NonceSize()
	if len(cifrado) < n+c.aead.Overhead() {
		return nil, errors.New("cifrado inválido")
	}
	return c.aead.Open(nil, cifrado[:n], cifrado[n:], nil)
}
