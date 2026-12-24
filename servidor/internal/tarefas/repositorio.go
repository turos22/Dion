package tarefas

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/turos22/Dion/servidor/internal/datas"
)

type consultor interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func travarUsuario(ctx context.Context, tx pgx.Tx, usuarioID uuid.UUID) error {
	_, err := tx.Exec(ctx, `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`, usuarioID.String())
	return err
}

func proximoCodigo(ctx context.Context, tx pgx.Tx, usuarioID, setorID uuid.UUID) (string, bool, error) {
	var prefixo string
	var n int
	err := tx.QueryRow(ctx,
		`UPDATE setores SET proximo_numero = proximo_numero + 1
		 WHERE id = $1 AND usuario_id = $2 AND NOT arquivado
		 RETURNING prefixo, proximo_numero - 1`, setorID, usuarioID).Scan(&prefixo, &n)
	if err == pgx.ErrNoRows {
		return "", false, nil
	}
	if err != nil {
		return "", false, err
	}
	return fmt.Sprintf("%s-%d", prefixo, n), true, nil
}

type infoPai struct {
	setorID    uuid.UUID
	recorrente bool
}

func obterPai(ctx context.Context, tx pgx.Tx, usuarioID, id uuid.UUID) (infoPai, bool, error) {
	var p infoPai
	err := tx.QueryRow(ctx,
		`SELECT setor_id, recorrencia IS NOT NULL FROM tarefas WHERE id = $1 AND usuario_id = $2 FOR SHARE`,
		id, usuarioID).Scan(&p.setorID, &p.recorrente)
	if err == pgx.ErrNoRows {
		return p, false, nil
	}
	return p, err == nil, err
}

func dataParaTempo(d *datas.Data) *time.Time {
	if d == nil {
		return nil
	}
	t := d.InicioEm(time.UTC)
	return &t
}

func tempoParaData(t *time.Time) *datas.Data {
	if t == nil {
		return nil
	}
	d := datas.Data{Ano: t.Year(), Mes: t.Month(), Dia: t.Day()}
	return &d
}

func formatarHora(h datas.HoraDoDia) string { return fmt.Sprintf("%02d:%02d", h.Hora, h.Minuto) }

func inserirTarefa(ctx context.Context, tx pgx.Tx, usuarioID, setorID uuid.UUID, codigo string, e EntradaTarefa, agora time.Time) (uuid.UUID, error) {
	var rec []byte
	if e.Recorrencia != nil {
		var err error
		if rec, err = json.Marshal(e.Recorrencia); err != nil {
			return uuid.Nil, err
		}
	}
	var id uuid.UUID
	err := tx.QueryRow(ctx, `INSERT INTO tarefas (
		usuario_id, setor_id, pai_id, codigo, nome, descricao, prioridade, origem_id, motivo, como, porque,
		inicio, fim, inicio_dia, fim_dia, dia_inteiro, datas_fixas, progresso_manual, lembrete_minutos_antes,
		recorrencia, criada_em, alterada_em)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$21)
		RETURNING id`,
		usuarioID, setorID, e.PaiID, codigo, e.Nome, e.Descricao, string(e.Prioridade), e.OrigemID, e.Motivo, e.Como, e.Porque,
		e.Inicio, e.Fim, dataParaTempo(e.InicioDia), dataParaTempo(e.FimDia), e.DiaInteiro, e.DatasFixas,
		e.ProgressoManual, e.LembreteMinutosAntes, rec, agora).Scan(&id)
	if err != nil {
		return uuid.Nil, err
	}
	for i, m := range e.Metas {
		if _, err := tx.Exec(ctx, `INSERT INTO metas (tarefa_id, ordem, texto, feita) VALUES ($1, $2, $3, $4)`,
			id, i, m.Texto, m.Feita); err != nil {
			return uuid.Nil, err
		}
	}
	for _, j := range e.Janelas {
		dias := make([]int32, len(j.DiasSemana))
		for i, d := range j.DiasSemana {
			dias[i] = int32(d)
		}
		if _, err := tx.Exec(ctx, `INSERT INTO janelas (tarefa_id, dias_semana, hora_inicio, hora_fim) VALUES ($1, $2, $3::time, $4::time)`,
			id, dias, formatarHora(j.Inicio), formatarHora(j.Fim)); err != nil {
			return uuid.Nil, err
		}
	}
	return id, nil
}

func origemExiste(ctx context.Context, tx pgx.Tx, usuarioID, id uuid.UUID) (bool, error) {
	var ok bool
	err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM origens WHERE id = $1 AND usuario_id = $2)`, id, usuarioID).Scan(&ok)
	return ok, err
}

func inserirCategorias(ctx context.Context, tx pgx.Tx, usuarioID, tarefaID uuid.UUID, ids []uuid.UUID) (int64, error) {
	tag, err := tx.Exec(ctx,
		`INSERT INTO tarefa_categorias (tarefa_id, categoria_id)
		 SELECT $1, id FROM categorias WHERE usuario_id = $2 AND id = ANY($3)`, tarefaID, usuarioID, ids)
	return tag.RowsAffected(), err
}

func ehDescendenteOuIgual(ctx context.Context, tx pgx.Tx, usuarioID, id, candidato uuid.UUID) (bool, error) {
	var ciclo bool
	err := tx.QueryRow(ctx, `WITH RECURSIVE ancestrais AS (
			SELECT id, pai_id FROM tarefas WHERE id = $2 AND usuario_id = $3
			UNION ALL
			SELECT t.id, t.pai_id FROM tarefas t JOIN ancestrais a ON t.id = a.pai_id
		) SELECT EXISTS (SELECT 1 FROM ancestrais WHERE id = $1)`, id, candidato, usuarioID).Scan(&ciclo)
	return ciclo, err
}

func trocarSetorDaSubarvore(ctx context.Context, tx pgx.Tx, usuarioID, id, setorID uuid.UUID) error {
	_, err := tx.Exec(ctx, `WITH RECURSIVE sub AS (
			SELECT id FROM tarefas WHERE id = $1 AND usuario_id = $2
			UNION ALL
			SELECT t.id FROM tarefas t JOIN sub ON t.pai_id = sub.id
		) UPDATE tarefas SET setor_id = $3 WHERE id IN (SELECT id FROM sub)`, id, usuarioID, setorID)
	return err
}

const colunasTarefa = `t.id, t.codigo, t.setor_id, t.pai_id, t.nome, t.descricao, t.prioridade, t.origem_id,
	t.motivo, t.como, t.porque, t.inicio, t.fim, t.inicio_dia, t.fim_dia, t.dia_inteiro, t.datas_fixas,
	t.progresso_manual, t.lembrete_minutos_antes, t.estado, t.recorrencia, t.criada_em, t.alterada_em, t.concluida_em`

// carregarSubarvores lê as tarefas que satisfazem o filtro e todos os seus descendentes,
// em ordem de criação, com metas, janelas e categorias.
func carregarSubarvores(ctx context.Context, q consultor, usuarioID uuid.UUID, filtro string, args ...any) ([]*Tarefa, error) {
	sql := `WITH RECURSIVE sub AS (
			SELECT id FROM tarefas WHERE usuario_id = $1 AND ` + filtro + `
			UNION ALL
			SELECT t.id FROM tarefas t JOIN sub ON t.pai_id = sub.id
		) SELECT ` + colunasTarefa + ` FROM tarefas t JOIN sub ON sub.id = t.id
		WHERE t.usuario_id = $1 ORDER BY t.criada_em, t.id`
	linhas, err := q.Query(ctx, sql, append([]any{usuarioID}, args...)...)
	if err != nil {
		return nil, err
	}
	var lista []*Tarefa
	porID := map[uuid.UUID]*Tarefa{}
	for linhas.Next() {
		var t Tarefa
		var prioridade, estado string
		var inicioDia, fimDia *time.Time
		var rec []byte
		if err := linhas.Scan(&t.ID, &t.Codigo, &t.SetorID, &t.PaiID, &t.Nome, &t.Descricao, &prioridade, &t.OrigemID,
			&t.Motivo, &t.Como, &t.Porque, &t.Inicio, &t.Fim, &inicioDia, &fimDia, &t.DiaInteiro, &t.DatasFixas,
			&t.ProgressoManual, &t.LembreteMinutosAntes, &estado, &rec, &t.CriadaEm, &t.AlteradaEm, &t.ConcluidaEm); err != nil {
			linhas.Close()
			return nil, err
		}
		t.Prioridade, t.Estado = Prioridade(prioridade), Estado(estado)
		t.InicioDia, t.FimDia = tempoParaData(inicioDia), tempoParaData(fimDia)
		if rec != nil {
			t.Recorrencia = &Regra{}
			if err := json.Unmarshal(rec, t.Recorrencia); err != nil {
				linhas.Close()
				return nil, fmt.Errorf("recorrência da tarefa %s: %w", t.ID, err)
			}
		}
		lista = append(lista, &t)
		porID[t.ID] = &t
	}
	if err := linhas.Err(); err != nil {
		return nil, err
	}
	if len(lista) == 0 {
		return nil, nil
	}
	ids := make([]uuid.UUID, len(lista))
	for i, t := range lista {
		ids[i] = t.ID
	}

	metas, err := q.Query(ctx, `SELECT tarefa_id, id, texto, feita FROM metas WHERE tarefa_id = ANY($1) ORDER BY tarefa_id, ordem`, ids)
	if err != nil {
		return nil, err
	}
	for metas.Next() {
		var tid uuid.UUID
		var m Meta
		if err := metas.Scan(&tid, &m.ID, &m.Texto, &m.Feita); err != nil {
			metas.Close()
			return nil, err
		}
		porID[tid].Metas = append(porID[tid].Metas, m)
	}
	if err := metas.Err(); err != nil {
		return nil, err
	}

	janelas, err := q.Query(ctx, `SELECT tarefa_id, dias_semana, to_char(hora_inicio, 'HH24:MI'), to_char(hora_fim, 'HH24:MI')
		FROM janelas WHERE tarefa_id = ANY($1) ORDER BY tarefa_id, hora_inicio, id`, ids)
	if err != nil {
		return nil, err
	}
	for janelas.Next() {
		var tid uuid.UUID
		var dias []int32
		var ini, fim string
		if err := janelas.Scan(&tid, &dias, &ini, &fim); err != nil {
			janelas.Close()
			return nil, err
		}
		var j Janela
		for _, d := range dias {
			j.DiasSemana = append(j.DiasSemana, time.Weekday(d))
		}
		if j.Inicio, err = datas.AnalisarHora(ini); err == nil {
			j.Fim, err = datas.AnalisarHora(fim)
		}
		if err != nil {
			janelas.Close()
			return nil, err
		}
		porID[tid].Janelas = append(porID[tid].Janelas, j)
	}
	if err := janelas.Err(); err != nil {
		return nil, err
	}

	cats, err := q.Query(ctx, `SELECT tarefa_id, categoria_id FROM tarefa_categorias WHERE tarefa_id = ANY($1) ORDER BY tarefa_id, categoria_id`, ids)
	if err != nil {
		return nil, err
	}
	for cats.Next() {
		var tid, cid uuid.UUID
		if err := cats.Scan(&tid, &cid); err != nil {
			cats.Close()
			return nil, err
		}
		porID[tid].CategoriaIDs = append(porID[tid].CategoriaIDs, cid)
	}
	return lista, cats.Err()
}
