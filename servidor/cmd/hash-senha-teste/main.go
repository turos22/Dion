// Gera o hash argon2id de uma senha de teste (uso exclusivo do scripts/e2e.sh).
package main

import (
	"fmt"
	"os"

	"github.com/turos22/Dion/servidor/internal/contas"
)

func main() {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "uso: hash-senha-teste <senha-de-teste>")
		os.Exit(2)
	}
	h, err := contas.GerarHash(os.Args[1])
	if err != nil {
		fmt.Fprintln(os.Stderr, "erro:", err)
		os.Exit(1)
	}
	fmt.Println(h)
}
