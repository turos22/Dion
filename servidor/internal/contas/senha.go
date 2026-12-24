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
	if len(partes) != 6 || partes[1] != "argon2id" {
		return false, errors.New("hash de senha em formato inválido")
	}
	var versao int
	if _, err := fmt.Sscanf(partes[2], "v=%d", &versao); err != nil || versao != argon2.Version {
		return false, errors.New("versão de argon2 não suportada")
	}
	var m, t uint32
	var p uint8
	if _, err := fmt.Sscanf(partes[3], "m=%d,t=%d,p=%d", &m, &t, &p); err != nil {
		return false, fmt.Errorf("parâmetros do hash inválidos: %w", err)
	}
	sal, err := b64.DecodeString(partes[4])
	if err != nil {
		return false, fmt.Errorf("sal inválido: %w", err)
	}
	esperada, err := b64.DecodeString(partes[5])
	if err != nil || len(esperada) == 0 {
		return false, errors.New("chave inválida no hash")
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
