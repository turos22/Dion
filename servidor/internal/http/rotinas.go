package http

import (
	"context"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/datas"
	"github.com/turos22/Dion/servidor/internal/rotinas"
)

func rotinaAPI(r rotinas.Rotina) Rotina {
	return Rotina{Id: r.ID, Nome: r.Nome, Icone: r.Icone, Cor: r.Cor, Frase: r.Frase, DiasSemana: r.DiasSemana,
		Horarios: r.Horarios, Ativa: r.Ativa, Ordem: r.Ordem, Sequencia: r.Sequencia, FeitaHoje: r.FeitaHoje, PrevistaHoje: r.PrevistaHoje}
}

func (s *servidor) hojeDo(ctx context.Context, u uuid.UUID) (datas.Data, error) {
	loc, err := contas.Fuso(ctx, s.d.Pool, u)
	if err != nil {
		return datas.Data{}, err
	}
	return datas.DeInstante(time.Now(), loc), nil
}

// comSituacao devolve a rotina com sequência e situação de hoje, relendo a lista.
func (s *servidor) comSituacao(ctx context.Context, u uuid.UUID, id uuid.UUID) (Rotina, error) {
	hoje, err := s.hojeDo(ctx, u)
	if err != nil {
		return Rotina{}, err
	}
	l, err := s.d.Rotinas.Listar(ctx, u, hoje)
	if err != nil {
		return Rotina{}, err
	}
	for _, r := range l {
		if r.ID == id {
			return rotinaAPI(r), nil
		}
	}
	return Rotina{}, rotinas.ErrNaoEncontrado
}

func (s *servidor) ListarRotinas(ctx context.Context, _ ListarRotinasRequestObject) (ListarRotinasResponseObject, error) {
	u := UsuarioDe(ctx)
	hoje, err := s.hojeDo(ctx, u)
	if err != nil {
		return nil, err
	}
	l, err := s.d.Rotinas.Listar(ctx, u, hoje)
	if err != nil {
		return nil, err
	}
	return ListarRotinas200JSONResponse(converter(l, rotinaAPI)), nil
}

func (s *servidor) CriarRotina(ctx context.Context, r CriarRotinaRequestObject) (CriarRotinaResponseObject, error) {
	u := UsuarioDe(ctx)
	x, err := s.d.Rotinas.Criar(ctx, u, rotinas.Entrada{Nome: r.Body.Nome, Icone: r.Body.Icone, Cor: r.Body.Cor,
		Frase: valor(r.Body.Frase), DiasSemana: r.Body.DiasSemana, Horarios: valor(r.Body.Horarios)})
	if err != nil {
		return nil, err
	}
	api, err := s.comSituacao(ctx, u, x.ID)
	if err != nil {
		return nil, err
	}
	return CriarRotina201JSONResponse(api), nil
}

func (s *servidor) EditarRotina(ctx context.Context, r EditarRotinaRequestObject) (EditarRotinaResponseObject, error) {
	u := UsuarioDe(ctx)
	atual, err := s.d.Rotinas.Obter(ctx, u, r.Id)
	if err != nil {
		return nil, err
	}
	e := rotinas.Entrada{Nome: atual.Nome, Icone: atual.Icone, Cor: corEditada(ctx, atual.Cor, r.Body.Cor), Frase: atual.Frase,
		DiasSemana: atual.DiasSemana, Horarios: atual.Horarios, Ativa: atual.Ativa}
	b := r.Body
	if b.Nome != nil {
		e.Nome = *b.Nome
	}
	if b.Icone != nil {
		e.Icone = *b.Icone
	}
	if b.Frase != nil {
		e.Frase = *b.Frase
	}
	if b.DiasSemana != nil {
		e.DiasSemana = *b.DiasSemana
	}
	if b.Horarios != nil {
		e.Horarios = *b.Horarios
	}
	if b.Ativa != nil {
		e.Ativa = *b.Ativa
	}
	if _, err := s.d.Rotinas.Editar(ctx, u, r.Id, e); err != nil {
		return nil, err
	}
	api, err := s.comSituacao(ctx, u, r.Id)
	if err != nil {
		return nil, err
	}
	return EditarRotina200JSONResponse(api), nil
}

func (s *servidor) ExcluirRotina(ctx context.Context, r ExcluirRotinaRequestObject) (ExcluirRotinaResponseObject, error) {
	if err := s.d.Rotinas.Excluir(ctx, UsuarioDe(ctx), r.Id); err != nil {
		return nil, err
	}
	return ExcluirRotina204Response{}, nil
}

func dataDoCaminho(s string) (datas.Data, error) {
	d, err := datas.Analisar(s)
	if err != nil {
		return datas.Data{}, fmt.Errorf("%w: %v", errValidacao, err)
	}
	return d, nil
}

func (s *servidor) MarcarRotina(ctx context.Context, r MarcarRotinaRequestObject) (MarcarRotinaResponseObject, error) {
	d, err := dataDoCaminho(r.Data)
	if err != nil {
		return nil, err
	}
	if err := s.d.Rotinas.Marcar(ctx, UsuarioDe(ctx), r.Id, d); err != nil {
		return nil, err
	}
	return MarcarRotina204Response{}, nil
}

func (s *servidor) DesmarcarRotina(ctx context.Context, r DesmarcarRotinaRequestObject) (DesmarcarRotinaResponseObject, error) {
	d, err := dataDoCaminho(r.Data)
	if err != nil {
		return nil, err
	}
	if err := s.d.Rotinas.Desmarcar(ctx, UsuarioDe(ctx), r.Id, d); err != nil {
		return nil, err
	}
	return DesmarcarRotina204Response{}, nil
}
