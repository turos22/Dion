package tarefas

import (
	"context"
	"errors"
	"testing"
)

func TestDestinoLembrete(t *testing.T) {
	a := novoAmbiente(t)
	ctx := context.Background()
	padrao := a.criar(t, EntradaTarefa{SetorID: &a.act})
	if padrao.LembreteDestino != DestinoApp {
		t.Fatalf("padrão: %q", padrao.LembreteDestino)
	}
	tf := a.criar(t, EntradaTarefa{SetorID: &a.act, LembreteDestino: DestinoGoogle})
	o, err := a.s.Obter(ctx, a.u, tf.ID)
	if err != nil || o.LembreteDestino != DestinoGoogle {
		t.Fatalf("leitura: %q %v", o.LembreteDestino, err)
	}
	ambos := DestinoAmbos
	ed, err := a.s.Editar(ctx, a.u, tf.ID, EdicaoTarefa{LembreteDestino: &ambos}, false)
	if err != nil || ed.LembreteDestino != DestinoAmbos {
		t.Fatalf("edição: %q %v", ed.LembreteDestino, err)
	}
	if _, err := a.s.Criar(ctx, a.u, EntradaTarefa{SetorID: &a.act, Nome: "x", LembreteDestino: "sms"}); !errors.Is(err, ErrValidacao) {
		t.Fatalf("inválido: %v", err)
	}
}
