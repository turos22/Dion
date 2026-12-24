package tarefas

type Estado string

const (
	EstadoAberta    Estado = "aberta"
	EstadoConcluida Estado = "concluida"
	EstadoCancelada Estado = "cancelada"
)

type ContagemOcorrencias struct{ Feitas, Consideradas int }

type NoProgresso struct {
	Estado      Estado
	Metas       []bool
	Manual      *int
	Filhos      []NoProgresso
	Ocorrencias *ContagemOcorrencias
}

// Progresso devolve 0 a 100, arredondado para baixo, com aritmética inteira.
func Progresso(n NoProgresso) int {
	if n.Manual != nil {
		return *n.Manual
	}
	switch n.Estado {
	case EstadoConcluida:
		return 100
	case EstadoCancelada:
		return 0
	}
	if n.Ocorrencias != nil {
		if n.Ocorrencias.Consideradas == 0 {
			return 0
		}
		return n.Ocorrencias.Feitas * 100 / n.Ocorrencias.Consideradas
	}

	soma, unidades := 0, 0
	for _, feita := range n.Metas {
		unidades++
		if feita {
			soma += 100
		}
	}
	for _, f := range n.Filhos {
		if f.Estado == EstadoCancelada {
			continue
		}
		unidades++
		soma += Progresso(f)
	}
	if unidades == 0 {
		return 0
	}
	return soma / unidades
}
