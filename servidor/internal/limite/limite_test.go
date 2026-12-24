package limite

import (
	"testing"
	"time"
)

func TestLimitador(t *testing.T) {
	agora := time.Date(2026, 12, 24, 10, 0, 0, 0, time.UTC)
	l := Novo(5, 15*time.Minute, func() time.Time { return agora })
	for i := 0; i < 5; i++ {
		if !l.Permitir("a") {
			t.Fatalf("tentativa %d deveria ser permitida", i+1)
		}
	}
	if l.Permitir("a") {
		t.Fatal("6ª tentativa deveria ser negada")
	}
	if !l.Permitir("b") {
		t.Fatal("outra chave deveria ser permitida")
	}
	agora = agora.Add(15 * time.Minute)
	if !l.Permitir("a") {
		t.Fatal("após a janela deveria voltar a permitir")
	}
}
