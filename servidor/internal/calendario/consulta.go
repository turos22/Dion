package calendario

import (
	"context"
	"fmt"
	"slices"
	"sort"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/datas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
)

type Consulta struct {
	pool    *pgxpool.Pool
	tarefas *tarefas.Servico
	setores *cadastros.Repositorio
	agora   func() time.Time
}

type Hoje struct {
	Data             datas.Data
	Atrasadas, DoDia []Item
}

func NovaConsulta(pool *pgxpool.Pool, tarefas *tarefas.Servico, agora func() time.Time) *Consulta {
	return &Consulta{pool: pool, tarefas: tarefas, setores: cadastros.NovoRepositorio(pool), agora: agora}
}

func (c *Consulta) fuso(ctx context.Context, usuarioID uuid.UUID) (*time.Location, error) {
	return contas.Fuso(ctx, c.pool, usuarioID)
}

func (c *Consulta) candidatas(ctx context.Context, usuarioID uuid.UUID) ([]Candidata, *time.Location, error) {
	loc, err := c.fuso(ctx, usuarioID)
	if err != nil {
		return nil, nil, err
	}
	folhas, err := c.tarefas.FolhasAbertas(ctx, usuarioID)
	if err != nil {
		return nil, nil, err
	}
	setores, err := c.setores.ListarSetores(ctx, usuarioID, false)
	if err != nil {
		return nil, nil, err
	}
	porSetor := map[uuid.UUID]cadastros.Setor{}
	for _, s := range setores {
		porSetor[s.ID] = s
	}
	ids := make([]uuid.UUID, len(folhas))
	for i, f := range folhas {
		ids[i] = f.Tarefa.ID
	}
	caminhos, err := c.caminhos(ctx, usuarioID, ids)
	if err != nil {
		return nil, nil, err
	}
	r := make([]Candidata, 0, len(folhas))
	for _, f := range folhas {
		s, ok := porSetor[f.Tarefa.SetorID]
		if !ok {
			continue
		}
		cam := caminhos[f.Tarefa.ID]
		if cam == nil {
			cam = []string{}
		}
		r = append(r, Candidata{Tarefa: f.Tarefa, Janelas: f.Tarefa.Janelas, Ocorrencias: f.Ocorrencias, Caminho: cam, Setor: s})
	}
	return r, loc, nil
}

// caminhos devolve, por folha, os nomes dos ancestrais da raiz ao pai direto.
func (c *Consulta) caminhos(ctx context.Context, usuarioID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID][]string, error) {
	r := map[uuid.UUID][]string{}
	if len(ids) == 0 {
		return r, nil
	}
	linhas, err := c.pool.Query(ctx, `WITH RECURSIVE anc AS (
			SELECT id AS folha, pai_id AS id, 1 AS nivel FROM tarefas
			WHERE usuario_id = $1 AND id = ANY($2) AND pai_id IS NOT NULL
			UNION ALL
			SELECT anc.folha, p.pai_id, anc.nivel + 1 FROM anc JOIN tarefas p ON p.id = anc.id
			WHERE p.pai_id IS NOT NULL
		) SELECT anc.folha, t.nome FROM anc JOIN tarefas t ON t.id = anc.id
		WHERE t.usuario_id = $1 ORDER BY anc.folha, anc.nivel DESC`, usuarioID, ids)
	if err != nil {
		return nil, fmt.Errorf("caminhos: %w", err)
	}
	defer linhas.Close()
	for linhas.Next() {
		var folha uuid.UUID
		var nome string
		if err := linhas.Scan(&folha, &nome); err != nil {
			return nil, err
		}
		r[folha] = append(r[folha], nome)
	}
	return r, linhas.Err()
}

func doDia(cs []Candidata, d datas.Data, loc *time.Location) []Item {
	itens := []Item{}
	for _, c := range cs {
		if it, ok := AparecemNoDia(c, d, loc); ok {
			itens = append(itens, it)
		}
	}
	Ordenar(itens)
	return itens
}

func (c *Consulta) Dia(ctx context.Context, usuarioID uuid.UUID, d datas.Data) ([]Item, error) {
	cs, loc, err := c.candidatas(ctx, usuarioID)
	if err != nil {
		return nil, err
	}
	return doDia(cs, d, loc), nil
}

func (c *Consulta) Mes(ctx context.Context, usuarioID uuid.UUID, ano int, mes time.Month) (map[datas.Data][]Item, error) {
	cs, loc, err := c.candidatas(ctx, usuarioID)
	if err != nil {
		return nil, err
	}
	ini := datas.Data{Ano: ano, Mes: mes, Dia: 1}
	return porDia(cs, ini, ini.Somar(31).Somar(-ini.Somar(31).Dia), loc), nil
}

// Intervalo devolve os itens de cada dia entre de e ate (inclusive); dias vazios ficam fora.
func (c *Consulta) Intervalo(ctx context.Context, usuarioID uuid.UUID, de, ate datas.Data) (map[datas.Data][]Item, *time.Location, error) {
	cs, loc, err := c.candidatas(ctx, usuarioID)
	if err != nil {
		return nil, nil, err
	}
	return porDia(cs, de, ate, loc), loc, nil
}

func porDia(cs []Candidata, de, ate datas.Data, loc *time.Location) map[datas.Data][]Item {
	r := map[datas.Data][]Item{}
	for d := de; !ate.Antes(d); d = d.Somar(1) {
		if itens := doDia(cs, d, loc); len(itens) > 0 {
			r[d] = itens
		}
	}
	return r
}

func (c *Consulta) Hoje(ctx context.Context, usuarioID uuid.UUID) (Hoje, error) {
	cs, loc, err := c.candidatas(ctx, usuarioID)
	if err != nil {
		return Hoje{}, err
	}
	agora := c.agora()
	h := Hoje{Data: datas.DeInstante(agora, loc), Atrasadas: []Item{}}
	var atrasadas []Candidata
	for _, cand := range cs {
		fim := cand.Tarefa.PeriodoEfetivo.Fim
		if cand.Tarefa.Recorrencia == nil && fim != nil && fim.Before(agora) {
			atrasadas = append(atrasadas, cand)
		}
	}
	sort.SliceStable(atrasadas, func(i, j int) bool {
		return atrasadas[i].Tarefa.PeriodoEfetivo.Fim.Before(*atrasadas[j].Tarefa.PeriodoEfetivo.Fim)
	})
	ja := map[uuid.UUID]bool{}
	for _, cand := range atrasadas {
		it := itemBase(cand)
		it.Atrasada, it.DiaDoPrazo = true, true
		h.Atrasadas = append(h.Atrasadas, it)
		ja[it.TarefaID] = true
	}
	h.DoDia = slices.DeleteFunc(doDia(cs, h.Data, loc), func(it Item) bool { return ja[it.TarefaID] })
	return h, nil
}

func (c *Consulta) EmAberto(ctx context.Context, usuarioID uuid.UUID) ([]Item, error) {
	cs, _, err := c.candidatas(ctx, usuarioID)
	if err != nil {
		return nil, err
	}
	var sem []Candidata
	for _, cand := range cs {
		p := cand.Tarefa.PeriodoEfetivo
		if cand.Tarefa.Recorrencia == nil && p.Inicio == nil && p.Fim == nil {
			sem = append(sem, cand)
		}
	}
	sort.SliceStable(sem, func(i, j int) bool { return sem[i].Tarefa.CriadaEm.After(sem[j].Tarefa.CriadaEm) })
	itens := make([]Item, len(sem))
	for i, cand := range sem {
		itens[i] = itemBase(cand)
	}
	return itens, nil
}
