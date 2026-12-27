package ia

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/turos22/Dion/servidor/internal/tarefas"
)

func TestSugerirReflexao(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	ana := novoUsuario(t, a.pool, "ana@exemplo.com")
	bia := novoUsuario(t, a.pool, "bia@exemplo.com")
	s := a.popular(ana, "a")
	tar, err := a.tar.Criar(ctx, ana, tarefas.EntradaTarefa{SetorID: &s.ID, Nome: "Correr 5 km", Motivo: "Saúde"})
	if err != nil {
		t.Fatal(err)
	}
	f := &Falso{Roteiro: []Resposta{{Texto: `{"motivo":"Saúde","como":"Três treinos por semana.","porque":"Mais disposição."}`, Parada: ParadaFim, Uso: Uso{Entrada: 100, Saida: 50}}}}
	sug := NovoSugestor(a.pool, a.repo, f, a.tar, 10, time.Now)
	if _, err := sug.Sugerir(ctx, bia, tar.ID); !errors.Is(err, tarefas.ErrNaoEncontrado) || len(f.Pedidos) != 0 {
		t.Fatalf("outro usuário: %v", err)
	}
	r, err := sug.Sugerir(ctx, ana, tar.ID)
	if err != nil || r.Como != "Três treinos por semana." || r.Porque != "Mais disposição." {
		t.Fatalf("sugestão: %+v %v", r, err)
	}
	p := f.Pedidos[0]
	if p.Formato == nil || len(p.Ferramentas) != 0 || !strings.Contains(string(p.Mensagens[0]), "Correr 5 km") {
		t.Fatalf("pedido: %+v", p)
	}
	if x, _ := a.tar.Obter(ctx, ana, tar.ID); x.Como != "" {
		t.Fatal("sugestão gravou na tarefa")
	}
	f.Roteiro = []Resposta{{Parada: ParadaRecusa}}
	if _, err := sug.Sugerir(ctx, ana, tar.ID); !errors.Is(err, ErrRecusa) {
		t.Fatalf("recusa: %v", err)
	}
	_ = a.repo.RegistrarUso(ctx, ana, "chat", "x", Uso{}, 10)
	if _, err := sug.Sugerir(ctx, ana, tar.ID); !errors.Is(err, ErrTeto) {
		t.Fatalf("teto: %v", err)
	}
}
