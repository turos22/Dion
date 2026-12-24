package tarefas

import (
	"context"
	"fmt"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/datas"
)

type FolhaAberta struct {
	Tarefa      Tarefa
	Ocorrencias map[datas.Data]EstadoOcorrencia
}

// FolhasAbertas devolve as folhas abertas de setores não arquivados, com progresso e período efetivo.
func (s *Servico) FolhasAbertas(ctx context.Context, usuarioID uuid.UUID) ([]FolhaAberta, error) {
	loc, err := s.fuso(ctx, usuarioID)
	if err != nil {
		return nil, err
	}
	lista, err := carregarSubarvores(ctx, s.pool, usuarioID, `estado = 'aberta'
		AND NOT EXISTS (SELECT 1 FROM tarefas f WHERE f.pai_id = tarefas.id)
		AND setor_id IN (SELECT id FROM setores WHERE usuario_id = $1 AND NOT arquivado)`)
	if err != nil {
		return nil, fmt.Errorf("folhas abertas: %w", err)
	}
	prog, err := s.dadosProgresso(ctx, s.pool, lista, loc)
	if err != nil {
		return nil, err
	}
	nos := montarArvore(lista, loc, prog)
	r := make([]FolhaAberta, len(nos))
	for i, n := range nos {
		ocs := map[datas.Data]EstadoOcorrencia{}
		for d, e := range prog.ocs[n.ID] {
			ocs[d] = EstadoOcorrencia(e)
		}
		r[i] = FolhaAberta{Tarefa: n.Tarefa, Ocorrencias: ocs}
	}
	return r, nil
}
