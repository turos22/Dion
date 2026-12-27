package ia

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/google/uuid"
)

func TestConsultarSoLeitura(t *testing.T) {
	a := novoAmbiente(t)
	u := novoUsuario(t, a.pool, "ana@exemplo.com")
	a.popular(u, "a")
	ctx := context.Background()
	r, err := a.f.Consultar(ctx, u, "listar_areas", json.RawMessage(`{}`))
	if err != nil || r.Erro {
		t.Fatalf("listar_areas: %+v %v", r, err)
	}
	r, err = a.f.Consultar(ctx, u, "propor_tarefa", json.RawMessage(`{"nome":"x","area":"Casa a"}`))
	if err != nil || !r.Erro {
		t.Fatalf("propor_tarefa deveria ser recusada: %+v %v", r, err)
	}
	for _, d := range a.f.DefinicoesConsulta() {
		if d.Nome == "propor_tarefa" {
			t.Fatal("DefinicoesConsulta inclui propor_tarefa")
		}
	}
}

func TestDadosDaTarefaEEntrada(t *testing.T) {
	a := novoAmbiente(t)
	u := novoUsuario(t, a.pool, "ana@exemplo.com")
	s := a.popular(u, "a")
	ctx := context.Background()
	d, err := a.f.DadosDaTarefa(ctx, u, json.RawMessage(`{"nome":" Ler ","area":"casa a","data":"2026-12-28","hora":"09:30","prioridade":"alta","descricao":null}`))
	if err != nil || d.Nome != "Ler" || d.SetorID != s.ID || d.Hora != "09:30" || d.Prioridade != "alta" {
		t.Fatalf("dados: %+v %v", d, err)
	}
	if _, err := a.f.DadosDaTarefa(ctx, u, json.RawMessage(`{"nome":"x","area":"Inexistente"}`)); !ErroDeEntrada(err) {
		t.Fatalf("área inexistente: %v", err)
	}
	if _, err := a.f.DadosDaTarefa(ctx, uuid.New(), json.RawMessage(`{"nome":"x","area":"Casa a"}`)); !ErroDeEntrada(err) {
		t.Fatalf("área de outro usuário: %v", err)
	}
	loc, _ := time.LoadLocation("America/Sao_Paulo")
	e, err := EntradaDeDados(d, loc)
	if err != nil || e.Inicio == nil || !e.Inicio.Equal(time.Date(2026, 12, 28, 9, 30, 0, 0, loc)) || *e.SetorID != s.ID {
		t.Fatalf("entrada: %+v %v", e, err)
	}
	d.Hora = ""
	e, _ = EntradaDeDados(d, loc)
	if !e.DiaInteiro || e.InicioDia == nil || e.InicioDia.String() != "2026-12-28" {
		t.Fatalf("dia inteiro: %+v", e)
	}
}
