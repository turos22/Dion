package contas

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"

	"golang.org/x/crypto/argon2"
)

var ErrHashInvalido = errors.New("hash de senha inválido")

var ErrSenhaFraca = errors.New("senha fraca: mínimo de 10 caracteres")

const (
	memoriaKiB = 65536
	iteracoes  = 3
	paralelo   = 2
	tamSal     = 16
	tamChave   = 32
)

var b64 = base64.RawStdEncoding

func GerarHash(senha string) (string, error) {
	sal := make([]byte, tamSal)
	if _, err := rand.Read(sal); err != nil {
		return "", fmt.Errorf("gerar sal: %w", err)
	}
	chave := argon2.IDKey([]byte(senha), sal, iteracoes, memoriaKiB, paralelo, tamChave)
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s",
		argon2.Version, memoriaKiB, iteracoes, paralelo, b64.EncodeToString(sal), b64.EncodeToString(chave)), nil
}

func ConferirSenha(hash, senha string) (bool, error) {
	partes := strings.Split(hash, "$")
	if len(partes) != 6 || partes[0] != "" || partes[1] != "argon2id" {
		return false, ErrHashInvalido
	}
	var versao int
	if _, err := fmt.Sscanf(partes[2], "v=%d", &versao); err != nil || versao != argon2.Version {
		return false, ErrHashInvalido
	}
	var m, t uint32
	var p uint8
	if _, err := fmt.Sscanf(partes[3], "m=%d,t=%d,p=%d", &m, &t, &p); err != nil {
		return false, ErrHashInvalido
	}
	if t < 1 || t > 10 || p < 1 || p > 16 || m < 8*uint32(p) || m > 1<<20 {
		return false, ErrHashInvalido
	}
	sal, err := b64.DecodeString(partes[4])
	if err != nil || len(sal) < 8 {
		return false, ErrHashInvalido
	}
	esperada, err := b64.DecodeString(partes[5])
	if err != nil || len(esperada) < 16 || len(esperada) > 64 {
		return false, ErrHashInvalido
	}
	obtida := argon2.IDKey([]byte(senha), sal, t, m, p, uint32(len(esperada)))
	return subtle.ConstantTimeCompare(esperada, obtida) == 1, nil
}

func ValidarSenhaNova(s string) error {
	if len([]rune(s)) < 10 {
		return ErrSenhaFraca
	}
	return nil
}
