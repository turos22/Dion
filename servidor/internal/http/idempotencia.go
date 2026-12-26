package http

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	limiteChave     = 100
	esperaPendente  = 5 * time.Second
	intervaloEspera = 50 * time.Millisecond
)

var (
	rotaOcorrencia  = regexp.MustCompile(`^` + prefixoAPI + `/tarefas/[^/]+/ocorrencias/[^/]+$`)
	rotaMarcaRotina = regexp.MustCompile(`^` + prefixoAPI + `/rotinas/[^/]+/marcas/[^/]+$`)
)

func comIdempotencia(r *http.Request) bool {
	return (r.Method == http.MethodPost && r.URL.Path == prefixoAPI+"/tarefas") ||
		(r.Method == http.MethodPut && rotaOcorrencia.MatchString(r.URL.Path)) ||
		((r.Method == http.MethodPut || r.Method == http.MethodDelete) && rotaMarcaRotina.MatchString(r.URL.Path))
}

type gravador struct {
	cabecalho http.Header
	status    int
	corpo     bytes.Buffer
}

func (g *gravador) Header() http.Header         { return g.cabecalho }
func (g *gravador) Write(b []byte) (int, error) { return g.corpo.Write(b) }
func (g *gravador) WriteHeader(s int) {
	if g.status == 0 {
		g.status = s
	}
}

type registro struct {
	hash     []byte
	status   *int
	resposta []byte
}

func repetir(w http.ResponseWriter, reg registro) {
	if len(reg.resposta) > 0 {
		w.Header().Set("Content-Type", "application/json")
	}
	w.WriteHeader(*reg.status)
	_, _ = w.Write(reg.resposta)
}

// idempotencia reserva a chave com uma linha pendente (status NULL) antes de executar,
// então só uma requisição concorrente com a mesma chave chega ao handler.
func idempotencia(pool *pgxpool.Pool, proximo http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, enviada := r.Header["Idempotency-Key"]
		if !enviada || !comIdempotencia(r) {
			proximo.ServeHTTP(w, r)
			return
		}
		chave := r.Header.Get("Idempotency-Key")
		if strings.TrimSpace(chave) == "" {
			escreverErro(w, r, fmt.Errorf("%w: Idempotency-Key vazia", errValidacao))
			return
		}
		if len(chave) > limiteChave {
			escreverErro(w, r, fmt.Errorf("%w: Idempotency-Key com mais de %d caracteres", errValidacao, limiteChave))
			return
		}
		corpo, err := io.ReadAll(r.Body)
		if err != nil {
			escreverErro(w, r, fmt.Errorf("%w: corpo ilegível", errValidacao))
			return
		}
		r.Body = io.NopCloser(bytes.NewReader(corpo))
		soma := sha256.Sum256(corpo)
		hash := soma[:]
		ctx, usuario := r.Context(), UsuarioDe(r.Context())

		tag, err := pool.Exec(ctx, `INSERT INTO idempotencia (usuario_id, chave, hash_corpo) VALUES ($1, $2, $3)
			ON CONFLICT DO NOTHING`, usuario, chave, hash)
		if err != nil {
			escreverErro(w, r, fmt.Errorf("reservar chave: %w", err))
			return
		}
		if tag.RowsAffected() == 0 {
			tag, err = pool.Exec(ctx, `UPDATE idempotencia SET criada_em = now(), hash_corpo = $3
				WHERE usuario_id = $1 AND chave = $2 AND status IS NULL AND criada_em < now() - interval '1 minute'`,
				usuario, chave, hash)
			if err != nil {
				escreverErro(w, r, fmt.Errorf("assumir chave: %w", err))
				return
			}
		}
		if tag.RowsAffected() == 0 {
			reg, err := aguardarRegistro(ctx, pool, usuario, chave, hash)
			switch {
			case err != nil:
				escreverErro(w, r, err)
			case !bytes.Equal(reg.hash, hash):
				escreverJSON(w, http.StatusUnprocessableEntity, Erro{Codigo: "idempotencia_divergente",
					Mensagem: "a Idempotency-Key já foi usada com outro corpo"})
			case reg.status == nil:
				escreverJSON(w, http.StatusConflict, Erro{Codigo: "idempotencia_em_andamento",
					Mensagem: "outra requisição com esta Idempotency-Key ainda está em andamento"})
			default:
				repetir(w, reg)
			}
			return
		}

		ctxFinal := context.WithoutCancel(ctx)
		liberar := func() error {
			_, err := pool.Exec(ctxFinal, `DELETE FROM idempotencia WHERE usuario_id = $1 AND chave = $2`, usuario, chave)
			return err
		}
		g := &gravador{cabecalho: http.Header{}}
		func() {
			defer func() {
				if p := recover(); p != nil {
					if err := liberar(); err != nil {
						slog.Error("liberar idempotência", "erro", err)
					}
					panic(p)
				}
			}()
			proximo.ServeHTTP(g, r)
		}()
		if g.status == 0 {
			g.status = http.StatusOK
		}
		if g.status >= 200 && g.status < 500 && !(g.status >= 300 && g.status < 400) {
			var resposta any
			if g.corpo.Len() > 0 && json.Valid(g.corpo.Bytes()) {
				resposta = json.RawMessage(g.corpo.Bytes())
			}
			_, err = pool.Exec(ctxFinal, `UPDATE idempotencia SET status = $3, resposta = $4
				WHERE usuario_id = $1 AND chave = $2`, usuario, chave, g.status, resposta)
		} else {
			err = liberar()
		}
		if err != nil {
			slog.Error("gravar idempotência", "erro", err)
		}
		for k, v := range g.cabecalho {
			w.Header()[k] = v
		}
		w.WriteHeader(g.status)
		_, _ = w.Write(g.corpo.Bytes())
	})
}

// aguardarRegistro espera a requisição dona da chave terminar; devolve status nil se ela não terminou
// a tempo ou liberou a reserva (erro 5xx), e devolve logo se o corpo diverge.
func aguardarRegistro(ctx context.Context, pool *pgxpool.Pool, usuario uuid.UUID, chave string, hash []byte) (registro, error) {
	limite := time.Now().Add(esperaPendente)
	for {
		var reg registro
		err := pool.QueryRow(ctx, `SELECT hash_corpo, status, resposta FROM idempotencia
			WHERE usuario_id = $1 AND chave = $2`, usuario, chave).Scan(&reg.hash, &reg.status, &reg.resposta)
		if errors.Is(err, pgx.ErrNoRows) {
			return registro{hash: hash}, nil
		}
		if err != nil {
			return registro{}, fmt.Errorf("ler chave: %w", err)
		}
		if reg.status != nil || !bytes.Equal(reg.hash, hash) || time.Now().After(limite) {
			return reg, nil
		}
		select {
		case <-ctx.Done():
			return registro{}, ctx.Err()
		case <-time.After(intervaloEspera):
		}
	}
}
