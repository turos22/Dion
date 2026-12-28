package ia

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/cadastros"
	"github.com/turos22/Dion/servidor/internal/calendario"
	"github.com/turos22/Dion/servidor/internal/datas"
	"github.com/turos22/Dion/servidor/internal/rotinas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
	"github.com/turos22/Dion/servidor/internal/testebanco"
)

type ambiente struct {
	t    *testing.T
	pool *pgxpool.Pool
	cad  *cadastros.Repositorio
	tar  *tarefas.Servico
	rot  *rotinas.Repositorio
	repo *Repositorio
	f    *Ferramentas
}

func novoAmbiente(t *testing.T) *ambiente {
	t.Helper()
	pool := testebanco.Novo(t)
	cad := cadastros.NovoRepositorio(pool)
	tar := tarefas.NovoServico(pool, cad, time.Now)
	rot := rotinas.NovoRepositorio(pool)
	repo := NovoRepositorio(pool)
	return &ambiente{t: t, pool: pool, cad: cad, tar: tar, rot: rot, repo: repo,
		f: NovasFerramentas(pool, cad, calendario.NovaConsulta(pool, tar, time.Now), rot, repo)}
}

// popular cria uma área "Casa" com uma tarefa aberta para hoje e uma concluída, e uma rotina.
func (a *ambiente) popular(u uuid.UUID, sufixo string) cadastros.Setor {
	a.t.Helper()
	ctx := context.Background()
	s, err := a.cad.CriarSetor(ctx, u, "Casa "+sufixo, "C"+strings.ToUpper(sufixo), nil, nil)
	if err != nil {
		a.t.Fatal(err)
	}
	loc, _ := time.LoadLocation("America/Sao_Paulo")
	hoje := datas.DeInstante(time.Now(), loc)
	if _, err := a.tar.Criar(ctx, u, tarefas.EntradaTarefa{SetorID: &s.ID, Nome: "Lavar louça " + sufixo, DiaInteiro: true, InicioDia: &hoje, FimDia: &hoje}); err != nil {
		a.t.Fatal(err)
	}
	feita, err := a.tar.Criar(ctx, u, tarefas.EntradaTarefa{SetorID: &s.ID, Nome: "Pagar conta " + sufixo})
	if err != nil {
		a.t.Fatal(err)
	}
	if _, err := a.tar.Concluir(ctx, u, feita.ID, false); err != nil {
		a.t.Fatal(err)
	}
	if _, err := a.rot.Criar(ctx, u, rotinas.Entrada{Nome: "Beber água " + sufixo, Icone: "cup-water", DiasSemana: []int{0, 1, 2, 3, 4, 5, 6}, Ativa: true}); err != nil {
		a.t.Fatal(err)
	}
	return s
}

func (a *ambiente) chamar(u, conversa uuid.UUID, nome, entrada string) Resultado {
	a.t.Helper()
	r, err := a.f.Executar(context.Background(), u, conversa, Chamada{ID: "t1", Nome: nome, Entrada: json.RawMessage(entrada)})
	if err != nil {
		a.t.Fatalf("%s: %v", nome, err)
	}
	return r
}

func TestDefinicoesStrict(t *testing.T) {
	for _, d := range (&Ferramentas{}).Definicoes() {
		props := d.Esquema["properties"].(map[string]any)
		req := d.Esquema["required"].([]string)
		if len(props) != len(req) || d.Esquema["additionalProperties"] != false {
			t.Fatalf("%s: strict exige todos os campos em required e additionalProperties false", d.Nome)
		}
	}
}

// A API rejeita enum junto de "type" em lista (ex.: ["string","null"]); enum anulável vai em anyOf.
func TestEnumSemTipoEmLista(t *testing.T) {
	for _, d := range append((&Ferramentas{}).Definicoes(), (&Ferramentas{}).DefinicoesConsulta()...) {
		for nome, p := range d.Esquema["properties"].(map[string]any) {
			campo := p.(map[string]any)
			if _, lista := campo["type"].([]string); lista && campo["enum"] != nil {
				t.Fatalf("%s.%s: enum com type em lista", d.Nome, nome)
			}
		}
	}
}

func TestFerramentasIsoladasPorUsuario(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	ana := novoUsuario(t, a.pool, "ana@exemplo.com")
	bia := novoUsuario(t, a.pool, "bia@exemplo.com")
	a.popular(ana, "a")
	sBia := a.popular(bia, "b")
	c, _ := a.repo.CriarConversa(ctx, ana)
	loc, _ := time.LoadLocation("America/Sao_Paulo")
	hoje := datas.DeInstante(time.Now(), loc).String()

	casos := []struct{ nome, entrada string }{
		{"buscar_tarefas", `{"texto":null,"area":null,"estado":null,"de":null,"ate":null}`},
		{"listar_areas", `{}`},
		{"contar_concluidas", `{"de":"` + hoje + `","ate":"` + hoje + `","area":null}`},
		{"agenda_do_dia", `{"data":"` + hoje + `"}`},
		{"listar_rotinas", `{}`},
	}
	for _, k := range casos {
		r := a.chamar(ana, c.ID, k.nome, k.entrada)
		if r.Erro || strings.Contains(r.Texto, " b\"") || strings.Contains(r.Texto, "Casa b") || strings.Contains(r.Texto, sBia.ID.String()) {
			t.Fatalf("%s vazou dados de outro usuário ou falhou: %s", k.nome, r.Texto)
		}
	}
	if r := a.chamar(ana, c.ID, "buscar_tarefas", `{"texto":null,"area":null,"estado":null,"de":null,"ate":null}`); !strings.Contains(r.Texto, "Lavar louça a") || !strings.Contains(r.Texto, "Pagar conta a") {
		t.Fatalf("buscar: %s", r.Texto)
	}
	if r := a.chamar(ana, c.ID, "buscar_tarefas", `{"texto":"louça","area":"casa a","estado":"aberta","de":null,"ate":null}`); !strings.Contains(r.Texto, "Lavar louça a") || strings.Contains(r.Texto, "Pagar") {
		t.Fatalf("buscar filtrado: %s", r.Texto)
	}
	if r := a.chamar(ana, c.ID, "contar_concluidas", `{"de":"`+hoje+`","ate":"`+hoje+`","area":null}`); !strings.Contains(r.Texto, `"concluidas":1`) {
		t.Fatalf("contar: %s", r.Texto)
	}
	if r := a.chamar(ana, c.ID, "agenda_do_dia", `{"data":"`+hoje+`"}`); !strings.Contains(r.Texto, "Lavar louça a") {
		t.Fatalf("agenda: %s", r.Texto)
	}
	if r := a.chamar(ana, c.ID, "listar_rotinas", `{}`); !strings.Contains(r.Texto, "Beber água a") {
		t.Fatalf("rotinas: %s", r.Texto)
	}
	// Propor com a área de outro usuário não acha a área.
	r := a.chamar(ana, c.ID, "propor_tarefa", `{"nome":"X","area":"`+sBia.ID.String()+`","data":null,"hora":null,"prioridade":null,"descricao":null}`)
	if !r.Erro || r.Proposta != nil {
		t.Fatalf("proposta com área de outro: %+v", r)
	}
}

func TestProporTarefaNaoGrava(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	ana := novoUsuario(t, a.pool, "ana@exemplo.com")
	s := a.popular(ana, "a")
	c, _ := a.repo.CriarConversa(ctx, ana)
	var antes, depois int
	_ = a.pool.QueryRow(ctx, `SELECT count(*) FROM tarefas`).Scan(&antes)
	r := a.chamar(ana, c.ID, "propor_tarefa", `{"nome":"Comprar pão","area":"casa A","data":"2026-12-30","hora":"08:30","prioridade":"alta","descricao":null}`)
	if r.Erro || r.Proposta == nil || r.Proposta.Dados.SetorID != s.ID || r.Proposta.Dados.Hora != "08:30" || r.Proposta.Estado != "pendente" {
		t.Fatalf("proposta: %+v", r)
	}
	_ = a.pool.QueryRow(ctx, `SELECT count(*) FROM tarefas`).Scan(&depois)
	if antes != depois {
		t.Fatal("propor_tarefa gravou tarefa")
	}
	for _, ruim := range []string{
		`{"nome":"","area":"casa a","data":null,"hora":null,"prioridade":null,"descricao":null}`,
		`{"nome":"X","area":"casa a","data":"2026-13-01","hora":null,"prioridade":null,"descricao":null}`,
		`{"nome":"X","area":"casa a","data":null,"hora":"08:00","prioridade":null,"descricao":null}`,
		`{"nome":"X","area":"casa a","data":null,"hora":null,"prioridade":"altissima","descricao":null}`,
	} {
		if r := a.chamar(ana, c.ID, "propor_tarefa", ruim); !r.Erro {
			t.Fatalf("aceitou %s", ruim)
		}
	}
	if r := a.chamar(ana, c.ID, "inexistente", `{}`); !r.Erro {
		t.Fatal("ferramenta inexistente")
	}
}
