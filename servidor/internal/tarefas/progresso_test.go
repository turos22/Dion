package tarefas

import "testing"

func intP(i int) *int { return &i }

func TestProgresso(t *testing.T) {
	casos := []struct {
		nome string
		n    NoProgresso
		quer int
	}{
		{
			nome: "2 de 4 metas",
			n:    NoProgresso{Estado: EstadoAberta, Metas: []bool{true, true, false, false}},
			quer: 50,
		},
		{
			nome: "metas e filho parcial arredonda para baixo",
			n: NoProgresso{
				Estado: EstadoAberta,
				Metas:  []bool{true},
				Filhos: []NoProgresso{
					{Estado: EstadoConcluida},
					{Estado: EstadoAberta, Metas: []bool{true, false}},
				},
			},
			quer: 83,
		},
		{
			nome: "filho cancelado ignorado",
			n: NoProgresso{
				Estado: EstadoAberta,
				Filhos: []NoProgresso{
					{Estado: EstadoConcluida},
					{Estado: EstadoCancelada},
				},
			},
			quer: 100,
		},
		{
			nome: "recorrente 2 feitas de 3 consideradas",
			n: NoProgresso{
				Estado:      EstadoAberta,
				Ocorrencias: &ContagemOcorrencias{Feitas: 2, Consideradas: 3},
			},
			quer: 66,
		},
		{
			nome: "manual vence as metas",
			n:    NoProgresso{Estado: EstadoAberta, Metas: []bool{true, true}, Manual: intP(30)},
			quer: 30,
		},
		{
			nome: "concluida sem unidades",
			n:    NoProgresso{Estado: EstadoConcluida},
			quer: 100,
		},
		{
			nome: "aberta sem unidades",
			n:    NoProgresso{Estado: EstadoAberta},
			quer: 0,
		},
		{
			nome: "cancelada zera",
			n:    NoProgresso{Estado: EstadoCancelada, Metas: []bool{true}},
			quer: 0,
		},
		{
			nome: "recorrente sem ocorrencias consideradas",
			n:    NoProgresso{Estado: EstadoAberta, Ocorrencias: &ContagemOcorrencias{}},
			quer: 0,
		},
		{
			nome: "tres de tres nao vira 99 por ponto flutuante",
			n:    NoProgresso{Estado: EstadoAberta, Metas: []bool{true, true, true}},
			quer: 100,
		},
		{
			nome: "dois terços de filhos com progresso aninhado",
			n: NoProgresso{
				Estado: EstadoAberta,
				Filhos: []NoProgresso{
					{Estado: EstadoAberta, Metas: []bool{true, true, true}},
					{Estado: EstadoAberta},
					{Estado: EstadoAberta, Metas: []bool{true}},
				},
			},
			quer: 66,
		},
	}
	for _, c := range casos {
		t.Run(c.nome, func(t *testing.T) {
			if got := Progresso(c.n); got != c.quer {
				t.Errorf("Progresso = %d, quer %d", got, c.quer)
			}
		})
	}
}
