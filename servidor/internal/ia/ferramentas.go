package ia

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/calendario"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/datas"
	"github.com/turos22/Dion/servidor/internal/rotinas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
)

const maxBusca = 50

// Ferramentas executa as ferramentas da IA sempre com o usuário da sessão; nenhuma grava tarefa.
type Ferramentas struct {
	pool       *pgxpool.Pool
	setores    *cadastros.Repositorio
	calendario *calendario.Consulta
	rotinas    *rotinas.Repositorio
	repo       *Repositorio
}

func NovasFerramentas(pool *pgxpool.Pool, setores *cadastros.Repositorio, cal *calendario.Consulta, rot *rotinas.Repositorio, repo *Repositorio) *Ferramentas {
	return &Ferramentas{pool: pool, setores: setores, calendario: cal, rotinas: rot, repo: repo}
}

// Resultado de uma ferramenta. Erro marca falha de entrada (vai como is_error para a IA corrigir).
type Resultado struct {
	Texto    string
	Erro     bool
	Proposta *Proposta
}

func texto(desc string) map[string]any { return map[string]any{"type": "string", "description": desc} }
func opcionalEnum(desc string, valores ...string) map[string]any {
	return map[string]any{"description": desc, "anyOf": []any{
		map[string]any{"type": "string", "enum": valores},
		map[string]any{"type": "null"},
	}}
}

func opcional(desc string) map[string]any {
	return map[string]any{"type": []string{"string", "null"}, "description": desc}
}

// esquema monta um objeto strict: todos os campos em required (os opcionais aceitam null).
func esquema(props map[string]any) map[string]any {
	req := make([]string, 0, len(props))
	for k := range props {
		req = append(req, k)
	}
	slices.Sort(req) // ordem fixa: o cache de prompt depende de bytes estáveis
	return map[string]any{"type": "object", "properties": props, "required": req, "additionalProperties": false}
}

func (f *Ferramentas) Definicoes() []Ferramenta {
	return []Ferramenta{
		{Nome: "buscar_tarefas", Descricao: "Busca tarefas do usuário (no máximo 50, as mais recentes primeiro). " +
			"Filtros opcionais: texto no nome/descrição/código, área (nome ou id), estado (aberta, concluida, cancelada) " +
			"e intervalo de datas YYYY-MM-DD (data de conclusão, ou prazo/início para as não concluídas).",
			Esquema: esquema(map[string]any{"texto": opcional("Trecho do nome, descrição ou código."), "area": opcional("Nome ou id da área."),
				"estado": opcionalEnum("estado", "aberta", "concluida", "cancelada"),
				"de":     opcional("Data inicial YYYY-MM-DD."), "ate": opcional("Data final YYYY-MM-DD.")})},
		{Nome: "listar_areas", Descricao: "Lista as áreas (setores) ativas do usuário, com id, nome e prefixo.",
			Esquema: esquema(map[string]any{})},
		{Nome: "contar_concluidas", Descricao: "Conta tarefas concluídas e ocorrências feitas de recorrentes entre duas datas (inclusive).",
			Esquema: esquema(map[string]any{"de": texto("Data inicial YYYY-MM-DD."), "ate": texto("Data final YYYY-MM-DD."), "area": opcional("Nome ou id da área.")})},
		{Nome: "agenda_do_dia", Descricao: "Itens da agenda do usuário numa data (tarefas com horário, de dia inteiro, prazos e ocorrências).",
			Esquema: esquema(map[string]any{"data": texto("Data YYYY-MM-DD.")})},
		{Nome: "listar_rotinas", Descricao: "Lista as rotinas do usuário com dias, horários, sequência e se foi feita hoje.",
			Esquema: esquema(map[string]any{})},
		{Nome: "propor_tarefa", Descricao: "Propõe uma tarefa nova. NÃO cria nada: o usuário vê um cartão e decide se cria. " +
			"Use listar_areas antes para escolher a área.",
			Esquema: esquema(map[string]any{"nome": texto("Nome curto da tarefa."), "area": texto("Nome ou id da área."),
				"data": opcional("Data YYYY-MM-DD."), "hora": opcional("Hora HH:MM; exige data."),
				"prioridade": opcionalEnum("prioridade", "baixa", "media", "alta", "urgente"),
				"descricao":  opcional("Detalhes.")})},
	}
}

var errEntrada = errors.New("entrada inválida")

func falhaEntrada(formato string, args ...any) error {
	return fmt.Errorf("%w: %s", errEntrada, fmt.Sprintf(formato, args...))
}

func jsonTexto(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}

// Executar roda uma chamada. Entrada ruim vira Resultado com Erro; erro devolvido é falha interna.
func (f *Ferramentas) Executar(ctx context.Context, usuarioID, conversaID uuid.UUID, c Chamada) (Resultado, error) {
	var (
		v   any
		p   *Proposta
		err error
	)
	switch c.Nome {
	case "buscar_tarefas":
		v, err = f.buscarTarefas(ctx, usuarioID, c.Entrada)
	case "listar_areas":
		v, err = f.listarAreas(ctx, usuarioID)
	case "contar_concluidas":
		v, err = f.contarConcluidas(ctx, usuarioID, c.Entrada)
	case "agenda_do_dia":
		v, err = f.agendaDoDia(ctx, usuarioID, c.Entrada)
	case "listar_rotinas":
		v, err = f.listarRotinas(ctx, usuarioID)
	case "propor_tarefa":
		p, err = f.proporTarefa(ctx, usuarioID, conversaID, c.Entrada)
		if p != nil {
			v = map[string]any{"proposta_id": p.ID, "situacao": "mostrada ao usuário; só vira tarefa se ele tocar em Criar"}
		}
	default:
		err = falhaEntrada("ferramenta desconhecida %q", c.Nome)
	}
	if errors.Is(err, errEntrada) {
		return Resultado{Texto: err.Error(), Erro: true}, nil
	}
	if err != nil {
		return Resultado{}, err
	}
	return Resultado{Texto: jsonTexto(v), Proposta: p}, nil
}

func ler(entrada json.RawMessage, alvo any) error {
	if len(entrada) == 0 {
		entrada = json.RawMessage(`{}`)
	}
	if err := json.Unmarshal(entrada, alvo); err != nil {
		return falhaEntrada("JSON inválido: %v", err)
	}
	return nil
}

func data(s *string, campo string) (*datas.Data, error) {
	if s == nil || *s == "" {
		return nil, nil
	}
	d, err := datas.Analisar(*s)
	if err != nil {
		return nil, falhaEntrada("%s: %v", campo, err)
	}
	return &d, nil
}

// areaDe acha uma área ativa do usuário por id ou nome (sem diferenciar maiúsculas).
func (f *Ferramentas) areaDe(ctx context.Context, usuarioID uuid.UUID, area string) (cadastros.Setor, error) {
	area = strings.TrimSpace(area)
	l, err := f.setores.ListarSetores(ctx, usuarioID, false)
	if err != nil {
		return cadastros.Setor{}, err
	}
	for _, s := range l {
		if s.ID.String() == strings.ToLower(area) || strings.EqualFold(s.Nome, area) {
			return s, nil
		}
	}
	return cadastros.Setor{}, falhaEntrada("área %q não encontrada; use listar_areas", area)
}

func (f *Ferramentas) fuso(ctx context.Context, usuarioID uuid.UUID) (*time.Location, error) {
	return contas.Fuso(ctx, f.pool, usuarioID)
}

type tarefaIA struct {
	Codigo     string  `json:"codigo"`
	Nome       string  `json:"nome"`
	Area       string  `json:"area"`
	Estado     string  `json:"estado"`
	Prioridade string  `json:"prioridade"`
	Descricao  string  `json:"descricao,omitempty"`
	Data       *string `json:"data,omitempty"`
	Concluida  *string `json:"concluida_em,omitempty"`
}

func (f *Ferramentas) buscarTarefas(ctx context.Context, usuarioID uuid.UUID, entrada json.RawMessage) (any, error) {
	var in struct{ Texto, Area, Estado, De, Ate *string }
	if err := ler(entrada, &in); err != nil {
		return nil, err
	}
	loc, err := f.fuso(ctx, usuarioID)
	if err != nil {
		return nil, err
	}
	de, err := data(in.De, "de")
	if err != nil {
		return nil, err
	}
	ate, err := data(in.Ate, "ate")
	if err != nil {
		return nil, err
	}
	// Data de referência: conclusão, senão prazo, senão início, no fuso do usuário.
	ref := `coalesce((t.concluida_em AT TIME ZONE $2)::date, t.fim_dia, (t.fim AT TIME ZONE $2)::date, t.inicio_dia, (t.inicio AT TIME ZONE $2)::date)`
	sql := `SELECT t.codigo, t.nome, s.nome, t.estado, t.prioridade, t.descricao, ` + ref + `, t.concluida_em
		FROM tarefas t JOIN setores s ON s.id = t.setor_id AND s.usuario_id = t.usuario_id WHERE t.usuario_id = $1`
	args := []any{usuarioID, loc.String()}
	if in.Texto != nil && strings.TrimSpace(*in.Texto) != "" {
		args = append(args, "%"+strings.TrimSpace(*in.Texto)+"%")
		n := len(args)
		sql += fmt.Sprintf(` AND (t.nome ILIKE $%d OR t.descricao ILIKE $%d OR t.codigo ILIKE $%d)`, n, n, n)
	}
	if in.Area != nil && strings.TrimSpace(*in.Area) != "" {
		s, err := f.areaDe(ctx, usuarioID, *in.Area)
		if err != nil {
			return nil, err
		}
		args = append(args, s.ID)
		sql += fmt.Sprintf(` AND t.setor_id = $%d`, len(args))
	}
	if in.Estado != nil && *in.Estado != "" {
		switch *in.Estado {
		case "aberta", "concluida", "cancelada":
		default:
			return nil, falhaEntrada("estado inválido %q", *in.Estado)
		}
		args = append(args, *in.Estado)
		sql += fmt.Sprintf(` AND t.estado = $%d`, len(args))
	}
	if de != nil {
		args = append(args, de.String())
		sql += fmt.Sprintf(` AND `+ref+` >= $%d::date`, len(args))
	}
	if ate != nil {
		args = append(args, ate.String())
		sql += fmt.Sprintf(` AND `+ref+` <= $%d::date`, len(args))
	}
	sql += fmt.Sprintf(` ORDER BY coalesce(t.concluida_em, t.alterada_em) DESC, t.id LIMIT %d`, maxBusca)
	linhas, err := f.pool.Query(ctx, sql, args...)
	if err != nil {
		return nil, err
	}
	l, err := pgx.CollectRows(linhas, func(r pgx.CollectableRow) (tarefaIA, error) {
		var x tarefaIA
		var dia *time.Time
		var concl *time.Time
		if err := r.Scan(&x.Codigo, &x.Nome, &x.Area, &x.Estado, &x.Prioridade, &x.Descricao, &dia, &concl); err != nil {
			return x, err
		}
		if dia != nil {
			s := dia.Format("2006-01-02")
			x.Data = &s
		}
		if concl != nil {
			s := concl.In(loc).Format(time.RFC3339)
			x.Concluida = &s
		}
		return x, nil
	})
	if err != nil {
		return nil, err
	}
	return map[string]any{"tarefas": l, "quantidade": len(l), "limite": maxBusca}, nil
}

func (f *Ferramentas) listarAreas(ctx context.Context, usuarioID uuid.UUID) (any, error) {
	l, err := f.setores.ListarSetores(ctx, usuarioID, false)
	if err != nil {
		return nil, err
	}
	out := make([]map[string]any, 0, len(l))
	for _, s := range l {
		out = append(out, map[string]any{"id": s.ID, "nome": s.Nome, "prefixo": s.Prefixo})
	}
	return map[string]any{"areas": out}, nil
}

func (f *Ferramentas) contarConcluidas(ctx context.Context, usuarioID uuid.UUID, entrada json.RawMessage) (any, error) {
	var in struct {
		De, Ate string
		Area    *string
	}
	if err := ler(entrada, &in); err != nil {
		return nil, err
	}
	de, err := data(&in.De, "de")
	if err != nil {
		return nil, err
	}
	ate, err := data(&in.Ate, "ate")
	if err != nil {
		return nil, err
	}
	if de == nil || ate == nil {
		return nil, falhaEntrada("de e ate são obrigatórios")
	}
	loc, err := f.fuso(ctx, usuarioID)
	if err != nil {
		return nil, err
	}
	var setor *uuid.UUID
	if in.Area != nil && strings.TrimSpace(*in.Area) != "" {
		s, err := f.areaDe(ctx, usuarioID, *in.Area)
		if err != nil {
			return nil, err
		}
		setor = &s.ID
	}
	var concluidas, ocorrencias int
	err = f.pool.QueryRow(ctx, `SELECT
		(SELECT count(*) FROM tarefas t WHERE t.usuario_id = $1 AND t.estado = 'concluida'
			AND (t.concluida_em AT TIME ZONE $2)::date BETWEEN $3::date AND $4::date AND ($5::uuid IS NULL OR t.setor_id = $5)),
		(SELECT count(*) FROM ocorrencias o JOIN tarefas t ON t.id = o.tarefa_id WHERE t.usuario_id = $1 AND o.estado = 'feita'
			AND o.data BETWEEN $3::date AND $4::date AND ($5::uuid IS NULL OR t.setor_id = $5))`,
		usuarioID, loc.String(), de.String(), ate.String(), setor).Scan(&concluidas, &ocorrencias)
	if err != nil {
		return nil, err
	}
	return map[string]any{"concluidas": concluidas, "ocorrencias_feitas": ocorrencias, "de": de.String(), "ate": ate.String()}, nil
}

func horaTexto(h *datas.HoraDoDia) *string {
	if h == nil {
		return nil
	}
	s := fmt.Sprintf("%02d:%02d", h.Hora, h.Minuto)
	return &s
}

func (f *Ferramentas) agendaDoDia(ctx context.Context, usuarioID uuid.UUID, entrada json.RawMessage) (any, error) {
	var in struct{ Data string }
	if err := ler(entrada, &in); err != nil {
		return nil, err
	}
	d, err := data(&in.Data, "data")
	if err != nil {
		return nil, err
	}
	if d == nil {
		return nil, falhaEntrada("data é obrigatória")
	}
	itens, err := f.calendario.Dia(ctx, usuarioID, *d)
	if err != nil {
		return nil, err
	}
	out := make([]map[string]any, 0, len(itens))
	for _, i := range itens {
		m := map[string]any{"codigo": i.Codigo, "nome": i.Nome, "area": i.SetorNome, "prioridade": i.Prioridade,
			"dia_inteiro": i.DiaInteiro, "dia_do_prazo": i.DiaDoPrazo, "atrasada": i.Atrasada, "progresso": i.Progresso}
		if h := horaTexto(i.Hora); h != nil {
			m["hora"] = *h
		}
		if h := horaTexto(i.HoraFim); h != nil {
			m["hora_fim"] = *h
		}
		if i.Ocorrencia != nil {
			m["ocorrencia"] = *i.Ocorrencia
		}
		out = append(out, m)
	}
	return map[string]any{"data": d.String(), "itens": out}, nil
}

func (f *Ferramentas) listarRotinas(ctx context.Context, usuarioID uuid.UUID) (any, error) {
	loc, err := f.fuso(ctx, usuarioID)
	if err != nil {
		return nil, err
	}
	l, err := f.rotinas.Listar(ctx, usuarioID, datas.DeInstante(time.Now(), loc))
	if err != nil {
		return nil, err
	}
	out := make([]map[string]any, 0, len(l))
	for _, r := range l {
		out = append(out, map[string]any{"nome": r.Nome, "frase": r.Frase, "dias_semana": r.DiasSemana, "horarios": r.Horarios,
			"ativa": r.Ativa, "sequencia": r.Sequencia, "feita_hoje": r.FeitaHoje, "prevista_hoje": r.PrevistaHoje})
	}
	return map[string]any{"rotinas": out, "dias_semana": "0 = domingo … 6 = sábado"}, nil
}

func (f *Ferramentas) proporTarefa(ctx context.Context, usuarioID, conversaID uuid.UUID, entrada json.RawMessage) (*Proposta, error) {
	d, err := f.DadosDaTarefa(ctx, usuarioID, entrada)
	if err != nil {
		return nil, err
	}
	p, err := f.repo.CriarProposta(ctx, usuarioID, conversaID, d)
	if err != nil {
		return nil, err
	}
	return &p, nil
}

// ErroDeEntrada diz se err veio de entrada inválida da IA ou do agente (e não de falha interna).
func ErroDeEntrada(err error) bool { return errors.Is(err, errEntrada) }

// DadosDaTarefa valida {nome, area, data?, hora?, prioridade?, descricao?} com as áreas do usuário.
// Usado por propor_tarefa (Chat) e criar_tarefa (MCP).
func (f *Ferramentas) DadosDaTarefa(ctx context.Context, usuarioID uuid.UUID, entrada json.RawMessage) (DadosProposta, error) {
	var in struct {
		Nome, Area                        string
		Data, Hora, Prioridade, Descricao *string
	}
	if err := ler(entrada, &in); err != nil {
		return DadosProposta{}, err
	}
	d := DadosProposta{Nome: strings.TrimSpace(in.Nome)}
	if d.Nome == "" || len([]rune(d.Nome)) > 200 {
		return d, falhaEntrada("nome vazio ou longo demais")
	}
	s, err := f.areaDe(ctx, usuarioID, in.Area)
	if err != nil {
		return d, err
	}
	d.SetorID, d.SetorNome = s.ID, s.Nome
	dia, err := data(in.Data, "data")
	if err != nil {
		return d, err
	}
	if dia != nil {
		d.Data = dia.String()
	}
	if in.Hora != nil && *in.Hora != "" {
		h, err := datas.AnalisarHora(*in.Hora)
		if err != nil {
			return d, falhaEntrada("hora: %v", err)
		}
		if dia == nil {
			return d, falhaEntrada("hora exige data")
		}
		d.Hora = *horaTexto(&h)
	}
	if in.Prioridade != nil && *in.Prioridade != "" {
		switch *in.Prioridade {
		case "baixa", "media", "alta", "urgente":
			d.Prioridade = *in.Prioridade
		default:
			return d, falhaEntrada("prioridade inválida %q", *in.Prioridade)
		}
	}
	if in.Descricao != nil {
		d.Descricao = strings.TrimSpace(*in.Descricao)
	}
	return d, nil
}

// EntradaDeDados: só data → dia inteiro naquele dia; data e hora → início naquele horário, no fuso do usuário.
func EntradaDeDados(d DadosProposta, loc *time.Location) (tarefas.EntradaTarefa, error) {
	setor := d.SetorID
	e := tarefas.EntradaTarefa{SetorID: &setor, Nome: d.Nome, Descricao: d.Descricao, Prioridade: tarefas.Prioridade(d.Prioridade)}
	if d.Data == "" {
		return e, nil
	}
	dia, err := datas.Analisar(d.Data)
	if err != nil {
		return e, fmt.Errorf("%w: %v", tarefas.ErrValidacao, err)
	}
	if d.Hora == "" {
		e.DiaInteiro, e.InicioDia, e.FimDia = true, &dia, &dia
		return e, nil
	}
	h, err := datas.AnalisarHora(d.Hora)
	if err != nil {
		return e, fmt.Errorf("%w: %v", tarefas.ErrValidacao, err)
	}
	inicio := time.Date(dia.Ano, dia.Mes, dia.Dia, h.Hora, h.Minuto, 0, 0, loc)
	e.Inicio = &inicio
	return e, nil
}

// DefinicoesConsulta são as ferramentas que só leem (sem propor_tarefa).
func (f *Ferramentas) DefinicoesConsulta() []Ferramenta {
	var out []Ferramenta
	for _, d := range f.Definicoes() {
		if d.Nome != "propor_tarefa" {
			out = append(out, d)
		}
	}
	return out
}

// Consultar executa uma ferramenta de leitura; propor_tarefa e nomes desconhecidos viram erro de entrada.
func (f *Ferramentas) Consultar(ctx context.Context, usuarioID uuid.UUID, nome string, entrada json.RawMessage) (Resultado, error) {
	if nome == "propor_tarefa" {
		return Resultado{Texto: "ferramenta indisponível aqui: " + nome, Erro: true}, nil
	}
	return f.Executar(ctx, usuarioID, uuid.Nil, Chamada{Nome: nome, Entrada: entrada})
}
