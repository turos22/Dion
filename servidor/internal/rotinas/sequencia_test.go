package rotinas

import (
	"testing"

	"github.com/turos22/Dion/servidor/internal/datas"
)

func d(s string) datas.Data {
	x, err := datas.Analisar(s)
	if err != nil {
		panic(err)
	}
	return x
}

func marcas(ss ...string) map[datas.Data]bool {
	m := map[datas.Data]bool{}
	for _, s := range ss {
		m[d(s)] = true
	}
	return m
}

func TestSequencia(t *testing.T) {
	todos := []int{0, 1, 2, 3, 4, 5, 6}
	hoje := d("2026-12-26") // sábado
	casos := []struct {
		nome   string
		dias   []int
		marcas map[datas.Data]bool
		quer   int
	}{
		{"vazia", todos, marcas(), 0},
		{"hoje marcado", todos, marcas("2026-12-26"), 1},
		{"hoje sem marca não quebra", todos, marcas("2026-12-25", "2026-12-24"), 2},
		{"buraco quebra", todos, marcas("2026-12-26", "2026-12-25", "2026-12-23"), 2},
		{"ontem sem marca quebra", todos, marcas("2026-12-24"), 0},
		// só segunda (1) e quarta (3): 21/12 seg, 23/12 qua; hoje sábado não previsto
		{"pula dias fora da semana", []int{1, 3}, marcas("2026-12-23", "2026-12-21", "2026-12-16"), 3},
		{"marca fora da semana não conta", []int{1, 3}, marcas("2026-12-25", "2026-12-23"), 1},
	}
	for _, c := range casos {
		if got := Sequencia(c.dias, c.marcas, hoje); got != c.quer {
			t.Errorf("%s: quer %d, veio %d", c.nome, c.quer, got)
		}
	}
}
