package http

import (
	"context"

	"github.com/turos22/Dion/servidor/internal/cadastros"
)

func setorAPI(s cadastros.Setor) Setor {
	r := Setor{Id: s.ID, Nome: s.Nome, Prefixo: s.Prefixo, Cor: s.Cor, Descricao: s.Descricao, Arquivado: s.Arquivado}
	if s.FotoVersao != nil {
		v := versaoFoto(cadastros.FotoSetor{AlteradaEm: *s.FotoVersao})
		r.FotoVersao = &v
	}
	return r
}

func categoriaAPI(c cadastros.Categoria) Categoria {
	return Categoria{Id: c.ID, Nome: c.Nome, Cor: c.Cor}
}

func origemAPI(o cadastros.Origem) Origem {
	return Origem{Id: o.ID, Nome: o.Nome}
}

func converter[D, A any](l []D, f func(D) A) []A {
	r := make([]A, 0, len(l))
	for _, x := range l {
		r = append(r, f(x))
	}
	return r
}

// corEditada aplica a semântica do PATCH: cor ausente mantém, cor null remove.
func corEditada(ctx context.Context, atual, nova *string) *string {
	if nova != nil || campoPresente(ctx, "cor") {
		return nova
	}
	return atual
}

func anulavelEditado(ctx context.Context, campo string, atual, novo *string) *string {
	if novo != nil || campoPresente(ctx, campo) {
		return novo
	}
	return atual
}

func textoEditado(atual string, novo *string) (string, error) {
	if novo == nil {
		return atual, nil
	}
	return *novo, exigir(*novo)
}

func (s *servidor) ListarSetores(ctx context.Context, r ListarSetoresRequestObject) (ListarSetoresResponseObject, error) {
	l, err := s.d.Cadastros.ListarSetores(ctx, UsuarioDe(ctx), r.Params.Arquivados != nil && *r.Params.Arquivados)
	if err != nil {
		return nil, err
	}
	return ListarSetores200JSONResponse(converter(l, setorAPI)), nil
}

func (s *servidor) CriarSetor(ctx context.Context, r CriarSetorRequestObject) (CriarSetorResponseObject, error) {
	if err := exigir(r.Body.Nome, r.Body.Prefixo); err != nil {
		return nil, err
	}
	st, err := s.d.Cadastros.CriarSetor(ctx, UsuarioDe(ctx), r.Body.Nome, r.Body.Prefixo, r.Body.Cor, r.Body.Descricao)
	if err != nil {
		return nil, err
	}
	return CriarSetor201JSONResponse(setorAPI(st)), nil
}

func (s *servidor) EditarSetor(ctx context.Context, r EditarSetorRequestObject) (EditarSetorResponseObject, error) {
	u := UsuarioDe(ctx)
	atual, err := s.d.Cadastros.ObterSetor(ctx, u, r.Id)
	if err != nil {
		return nil, err
	}
	nome, err := textoEditado(atual.Nome, r.Body.Nome)
	if err != nil {
		return nil, err
	}
	prefixo, err := textoEditado(atual.Prefixo, r.Body.Prefixo)
	if err != nil {
		return nil, err
	}
	st, err := s.d.Cadastros.EditarSetor(ctx, u, r.Id, nome, prefixo, corEditada(ctx, atual.Cor, r.Body.Cor), anulavelEditado(ctx, "descricao", atual.Descricao, r.Body.Descricao))
	if err != nil {
		return nil, err
	}
	return EditarSetor200JSONResponse(setorAPI(st)), nil
}

func (s *servidor) ArquivarSetor(ctx context.Context, r ArquivarSetorRequestObject) (ArquivarSetorResponseObject, error) {
	if err := s.d.Cadastros.ArquivarSetor(ctx, UsuarioDe(ctx), r.Id, true); err != nil {
		return nil, err
	}
	return ArquivarSetor204Response{}, nil
}

func (s *servidor) DesarquivarSetor(ctx context.Context, r DesarquivarSetorRequestObject) (DesarquivarSetorResponseObject, error) {
	if err := s.d.Cadastros.ArquivarSetor(ctx, UsuarioDe(ctx), r.Id, false); err != nil {
		return nil, err
	}
	return DesarquivarSetor204Response{}, nil
}

func (s *servidor) ListarCategorias(ctx context.Context, _ ListarCategoriasRequestObject) (ListarCategoriasResponseObject, error) {
	l, err := s.d.Cadastros.ListarCategorias(ctx, UsuarioDe(ctx))
	if err != nil {
		return nil, err
	}
	return ListarCategorias200JSONResponse(converter(l, categoriaAPI)), nil
}

func (s *servidor) CriarCategoria(ctx context.Context, r CriarCategoriaRequestObject) (CriarCategoriaResponseObject, error) {
	if err := exigir(r.Body.Nome); err != nil {
		return nil, err
	}
	c, err := s.d.Cadastros.CriarCategoria(ctx, UsuarioDe(ctx), r.Body.Nome, r.Body.Cor)
	if err != nil {
		return nil, err
	}
	return CriarCategoria201JSONResponse(categoriaAPI(c)), nil
}

func (s *servidor) EditarCategoria(ctx context.Context, r EditarCategoriaRequestObject) (EditarCategoriaResponseObject, error) {
	u := UsuarioDe(ctx)
	l, err := s.d.Cadastros.ListarCategorias(ctx, u)
	if err != nil {
		return nil, err
	}
	var atual *cadastros.Categoria
	for i := range l {
		if l[i].ID == r.Id {
			atual = &l[i]
		}
	}
	if atual == nil {
		return nil, cadastros.ErrNaoEncontrado
	}
	nome, err := textoEditado(atual.Nome, r.Body.Nome)
	if err != nil {
		return nil, err
	}
	c, err := s.d.Cadastros.EditarCategoria(ctx, u, r.Id, nome, corEditada(ctx, atual.Cor, r.Body.Cor))
	if err != nil {
		return nil, err
	}
	return EditarCategoria200JSONResponse(categoriaAPI(c)), nil
}

func (s *servidor) ExcluirCategoria(ctx context.Context, r ExcluirCategoriaRequestObject) (ExcluirCategoriaResponseObject, error) {
	if err := s.d.Cadastros.ExcluirCategoria(ctx, UsuarioDe(ctx), r.Id); err != nil {
		return nil, err
	}
	return ExcluirCategoria204Response{}, nil
}

func (s *servidor) ListarOrigens(ctx context.Context, _ ListarOrigensRequestObject) (ListarOrigensResponseObject, error) {
	l, err := s.d.Cadastros.ListarOrigens(ctx, UsuarioDe(ctx))
	if err != nil {
		return nil, err
	}
	return ListarOrigens200JSONResponse(converter(l, origemAPI)), nil
}

func (s *servidor) CriarOrigem(ctx context.Context, r CriarOrigemRequestObject) (CriarOrigemResponseObject, error) {
	if err := exigir(r.Body.Nome); err != nil {
		return nil, err
	}
	o, err := s.d.Cadastros.CriarOrigem(ctx, UsuarioDe(ctx), r.Body.Nome)
	if err != nil {
		return nil, err
	}
	return CriarOrigem201JSONResponse(origemAPI(o)), nil
}

func (s *servidor) EditarOrigem(ctx context.Context, r EditarOrigemRequestObject) (EditarOrigemResponseObject, error) {
	u := UsuarioDe(ctx)
	if r.Body.Nome == nil {
		l, err := s.d.Cadastros.ListarOrigens(ctx, u)
		if err != nil {
			return nil, err
		}
		for _, o := range l {
			if o.ID == r.Id {
				return EditarOrigem200JSONResponse(origemAPI(o)), nil
			}
		}
		return nil, cadastros.ErrNaoEncontrado
	}
	if err := exigir(*r.Body.Nome); err != nil {
		return nil, err
	}
	o, err := s.d.Cadastros.EditarOrigem(ctx, u, r.Id, *r.Body.Nome)
	if err != nil {
		return nil, err
	}
	return EditarOrigem200JSONResponse(origemAPI(o)), nil
}

func (s *servidor) ExcluirOrigem(ctx context.Context, r ExcluirOrigemRequestObject) (ExcluirOrigemResponseObject, error) {
	if err := s.d.Cadastros.ExcluirOrigem(ctx, UsuarioDe(ctx), r.Id); err != nil {
		return nil, err
	}
	return ExcluirOrigem204Response{}, nil
}
