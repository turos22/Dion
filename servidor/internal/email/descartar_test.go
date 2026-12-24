package email

import (
	"bytes"
	"context"
	"log/slog"
	"strings"
	"testing"
)

func TestDescartarNaoGuardaNemLogaSegredo(t *testing.T) {
	var buf bytes.Buffer
	r := NovoDescartar(slog.New(slog.NewJSONHandler(&buf, nil)))
	if err := r.Enviar(context.Background(), Mensagem{Para: "ana@exemplo.com", Assunto: "x", Corpo: "token-secreto"}); err != nil {
		t.Fatal(err)
	}
	s := buf.String()
	if strings.Contains(s, "token-secreto") || strings.Contains(s, "ana@") {
		t.Fatalf("log vaza dado: %s", s)
	}
	if !strings.Contains(s, "exemplo.com") {
		t.Fatalf("esperava domínio no log: %s", s)
	}
}
