package tarefas

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/datas"
)

type dadosProgresso struct {
	hoje datas.Data
	ocs  map[uuid.UUID]map[datas.Data]string
}

func (d *dadosProgresso) contagem(t *Tarefa) *ContagemOcorrencias {
	c := &ContagemOcorrencias{}
	marcas := d.ocs[t.ID]
	for _, dia := range t.Recorrencia.Ocorrencias(t.Recorrencia.Inicio, d.hoje) {
		switch marcas[dia] {
		case "pulada":
		case "feita":
			c.Feitas++
			c.Consideradas++
		default:
			c.Consideradas++
		}
	}
	return c
}

func (s *Servico) dadosProgresso(ctx context.Context, q consultor, lista []*Tarefa, loc *time.Location) (*dadosProgresso, error) {
	var ids []uuid.UUID
	for _, t := range lista {
		if t.Recorrencia != nil {
			ids = append(ids, t.ID)
		}
	}
	d := &dadosProgresso{hoje: datas.DeInstante(s.agora(), loc), ocs: map[uuid.UUID]map[datas.Data]string{}}
	if len(ids) == 0 {
		return d, nil
	}
	ocs, err := carregarOcorrencias(ctx, q, ids)
	if err != nil {
		return nil, fmt.Errorf("carregar ocorrências: %w", err)
	}
	d.ocs = ocs
	return d, nil
}

func (s *Servico) Concluir(ctx context.Context, usuarioID, id uuid.UUID, confirmar bool) (Tarefa, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Tarefa{}, err
	}
	defer tx.Rollback(ctx)
	if err := travarUsuario(ctx, tx, usuarioID); err != nil {
		return Tarefa{}, err
	}
	lista, err := carregarSubarvores(ctx, tx, usuarioID, `id = $2`, id)
	if err != nil {
		return Tarefa{}, fmt.Errorf("concluir tarefa: %w", err)
	}
	var alvos []uuid.UUID
	abertos := 0
	encontrada := false
	for _, t := range lista {
		if t.ID == id {
			encontrada = true
			alvos = append(alvos, t.ID)
			continue
		}
		if t.Estado == EstadoAberta {
			abertos++
			alvos = append(alvos, t.ID)
		}
	}
	if !encontrada {
		return Tarefa{}, ErrNaoEncontrado
	}
	if abertos > 0 && !confirmar {
		return Tarefa{}, ErrFilhosAbertos{Quantidade: abertos}
	}
	agora := s.agora()
	if _, err := tx.Exec(ctx, `UPDATE tarefas SET estado = 'concluida', concluida_em = COALESCE(concluida_em, $3), alterada_em = $3
		WHERE usuario_id = $1 AND id = ANY($2)`, usuarioID, alvos, agora); err != nil {
		return Tarefa{}, fmt.Errorf("concluir tarefa: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return Tarefa{}, err
	}
	return s.Obter(ctx, usuarioID, id)
}

func (s *Servico) mudarEstado(ctx context.Context, usuarioID, id uuid.UUID, estado Estado) (Tarefa, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Tarefa{}, err
	}
	defer tx.Rollback(ctx)
	if err := travarUsuario(ctx, tx, usuarioID); err != nil {
		return Tarefa{}, err
	}
	var concluidaEm *time.Time
	if estado == EstadoConcluida {
		agora := s.agora()
		concluidaEm = &agora
	}
	tag, err := tx.Exec(ctx, `UPDATE tarefas SET estado = $3, concluida_em = $4, alterada_em = $5
		WHERE id = $1 AND usuario_id = $2`, id, usuarioID, string(estado), concluidaEm, s.agora())
	if err != nil {
		return Tarefa{}, fmt.Errorf("mudar estado da tarefa: %w", err)
	}
	if tag.RowsAffected() == 0 {
		return Tarefa{}, ErrNaoEncontrado
	}
	if err := tx.Commit(ctx); err != nil {
		return Tarefa{}, err
	}
	return s.Obter(ctx, usuarioID, id)
}

func (s *Servico) Cancelar(ctx context.Context, usuarioID, id uuid.UUID) (Tarefa, error) {
	return s.mudarEstado(ctx, usuarioID, id, EstadoCancelada)
}

func (s *Servico) Reabrir(ctx context.Context, usuarioID, id uuid.UUID) (Tarefa, error) {
	return s.mudarEstado(ctx, usuarioID, id, EstadoAberta)
}

func (s *Servico) MarcarOcorrencia(ctx context.Context, usuarioID, id uuid.UUID, data datas.Data, estado EstadoOcorrencia) error {
	switch estado {
	case OcorrenciaFeita, OcorrenciaPulada, OcorrenciaPendente:
	default:
		return invalido("estado de ocorrência desconhecido")
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	if err := travarUsuario(ctx, tx, usuarioID); err != nil {
		return err
	}
	lista, err := carregarSubarvores(ctx, tx, usuarioID, `id = $2`, id)
	if err != nil {
		return fmt.Errorf("marcar ocorrência: %w", err)
	}
	var t *Tarefa
	for _, c := range lista {
		if c.ID == id {
			t = c
		}
	}
	if t == nil {
		return ErrNaoEncontrado
	}
	if t.Recorrencia == nil {
		return ErrNaoRecorrente
	}
	if len(t.Recorrencia.Ocorrencias(data, data)) == 0 {
		return ErrOcorrenciaInexistente
	}
	if estado == OcorrenciaPendente {
		_, err = tx.Exec(ctx, `DELETE FROM ocorrencias WHERE tarefa_id = $1 AND data = $2`, id, data.InicioEm(time.UTC))
	} else {
		_, err = tx.Exec(ctx, `INSERT INTO ocorrencias (tarefa_id, data, estado, marcada_em) VALUES ($1, $2, $3, $4)
			ON CONFLICT (tarefa_id, data) DO UPDATE SET estado = EXCLUDED.estado, marcada_em = EXCLUDED.marcada_em`,
			id, data.InicioEm(time.UTC), string(estado), s.agora())
	}
	if err != nil {
		return fmt.Errorf("marcar ocorrência: %w", err)
	}
	return tx.Commit(ctx)
}
