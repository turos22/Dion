package ia

import (
	"math"
	"testing"
)

func TestCusto(t *testing.T) {
	c := Custo(Uso{Entrada: 1_000_000, Saida: 1_000_000, CacheLeitura: 1_000_000, CacheEscrita: 1_000_000})
	if math.Abs(c-(4+20+0.20+5)) > 1e-9 {
		t.Fatalf("custo: %v", c)
	}
	if Custo(Uso{}) != 0 {
		t.Fatal("custo zero")
	}
}
