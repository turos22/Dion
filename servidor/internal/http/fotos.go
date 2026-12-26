package http

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"

	"github.com/turos22/Dion/servidor/internal/cadastros"
)

const limiteFoto = 1 << 20

var (
	errFotoGrande   = errors.New("foto com mais de 1 MB")
	errTipoInvalido = errors.New("tipo de foto inválido: use JPEG, PNG ou WebP")
)

var tiposFoto = map[string]bool{"image/jpeg": true, "image/png": true, "image/webp": true}

func versaoFoto(f cadastros.FotoSetor) string {
	return strconv.FormatInt(f.AlteradaEm.UnixMicro(), 36)
}

func (s *servidor) GravarFotoSetor(ctx context.Context, r GravarFotoSetorRequestObject) (GravarFotoSetorResponseObject, error) {
	if !tiposFoto[r.ContentType] {
		return nil, errTipoInvalido
	}
	dados, err := io.ReadAll(io.LimitReader(r.Body, limiteFoto+1))
	var excedeu *http.MaxBytesError
	if errors.As(err, &excedeu) || len(dados) > limiteFoto {
		return nil, errFotoGrande
	}
	if err != nil {
		return nil, fmt.Errorf("%w: corpo ilegível", errValidacao)
	}
	if len(dados) == 0 {
		return nil, fmt.Errorf("%w: foto vazia", errValidacao)
	}
	if err := s.d.Cadastros.GravarFotoSetor(ctx, UsuarioDe(ctx), r.Id, r.ContentType, dados); err != nil {
		return nil, err
	}
	return GravarFotoSetor204Response{}, nil
}

func (s *servidor) ObterFotoSetor(ctx context.Context, r ObterFotoSetorRequestObject) (ObterFotoSetorResponseObject, error) {
	f, err := s.d.Cadastros.ObterFotoSetor(ctx, UsuarioDe(ctx), r.Id)
	if err != nil {
		return nil, err
	}
	etag := `"` + versaoFoto(f) + `"`
	if r.Params.IfNoneMatch != nil && *r.Params.IfNoneMatch == etag {
		return ObterFotoSetor304Response{}, nil
	}
	cache := "private, max-age=31536000"
	return ObterFotoSetor200ImageResponse{Body: bytes.NewReader(f.Dados), ContentType: f.Tipo, ContentLength: int64(len(f.Dados)),
		Headers: ObterFotoSetor200ResponseHeaders{CacheControl: &cache, ETag: &etag}}, nil
}

func (s *servidor) RemoverFotoSetor(ctx context.Context, r RemoverFotoSetorRequestObject) (RemoverFotoSetorResponseObject, error) {
	if err := s.d.Cadastros.RemoverFotoSetor(ctx, UsuarioDe(ctx), r.Id); err != nil {
		return nil, err
	}
	return RemoverFotoSetor204Response{}, nil
}
