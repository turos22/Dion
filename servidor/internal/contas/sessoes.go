package contas

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
)

const (
	duracaoAcesso    = 15 * time.Minute
	duracaoRenovacao = 30 * 24 * time.Hour
)

var ErrSessaoInvalida = errors.New("sessão inválida")

type Sessao struct {
	Acesso, Renovacao string
	AcessoExpira      time.Time
}

func novoToken() (string, []byte, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", nil, fmt.Errorf("gerar token: %w", err)
	}
	t := base64.RawURLEncoding.EncodeToString(b)
	return t, hashToken(t), nil
}

func hashToken(t string) []byte {
	h := sha256.Sum256([]byte(t))
	return h[:]
}

func (s *Servico) emitirSessao(ctx context.Context, tx pgx.Tx, usuarioID, familia uuid.UUID) (Sessao, error) {
	acesso, acessoHash, err := novoToken()
	if err != nil {
		return Sessao{}, err
	}
	renovacao, renovacaoHash, err := novoToken()
	if err != nil {
		return Sessao{}, err
	}
	agora := s.agora().UTC()
	expira := agora.Add(duracaoAcesso)
	_, err = tx.Exec(ctx, `INSERT INTO sessoes (usuario_id, familia, acesso_hash, acesso_expira, renovacao_hash, renovacao_expira, criada_em)
		VALUES ($1, $2, $3, $4, $5, $6, $7)`,
		usuarioID, familia, acessoHash, expira, renovacaoHash, agora.Add(duracaoRenovacao), agora)
	if err != nil {
		return Sessao{}, fmt.Errorf("criar sessão: %w", err)
	}
	return Sessao{Acesso: acesso, Renovacao: renovacao, AcessoExpira: expira}, nil
}

func (s *Servico) novaSessao(ctx context.Context, usuarioID uuid.UUID) (Sessao, error) {
	var sessao Sessao
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var err error
		sessao, err = s.emitirSessao(ctx, tx, usuarioID, uuid.New())
		return err
	})
	return sessao, err
}

func (s *Servico) Renovar(ctx context.Context, renovacao string) (Sessao, error) {
	var sessao Sessao
	reuso := false
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		var id, usuarioID, familia uuid.UUID
		var expira time.Time
		var substituida, revogada *time.Time
		err := tx.QueryRow(ctx, `SELECT id, usuario_id, familia, renovacao_expira, substituida_em, revogada_em
			FROM sessoes WHERE renovacao_hash = $1 FOR UPDATE`, hashToken(renovacao)).
			Scan(&id, &usuarioID, &familia, &expira, &substituida, &revogada)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrSessaoInvalida
		}
		if err != nil {
			return fmt.Errorf("renovar: %w", err)
		}
		agora := s.agora().UTC()
		if substituida != nil {
			if _, err := tx.Exec(ctx, `UPDATE sessoes SET revogada_em = $2 WHERE familia = $1 AND revogada_em IS NULL`, familia, agora); err != nil {
				return fmt.Errorf("revogar família: %w", err)
			}
			reuso = true
			return nil
		}
		if revogada != nil || !agora.Before(expira) {
			return ErrSessaoInvalida
		}
		if _, err := tx.Exec(ctx, `UPDATE sessoes SET substituida_em = $2 WHERE id = $1`, id, agora); err != nil {
			return fmt.Errorf("renovar: %w", err)
		}
		sessao, err = s.emitirSessao(ctx, tx, usuarioID, familia)
		return err
	})
	if err != nil {
		return Sessao{}, err
	}
	if reuso {
		s.log.Warn("reuso de token de renovação; família revogada")
		return Sessao{}, ErrSessaoInvalida
	}
	return sessao, nil
}

func (s *Servico) Sair(ctx context.Context, renovacao string) error {
	_, err := s.pool.Exec(ctx, `UPDATE sessoes SET revogada_em = $2
		WHERE familia = (SELECT familia FROM sessoes WHERE renovacao_hash = $1) AND revogada_em IS NULL`,
		hashToken(renovacao), s.agora().UTC())
	if err != nil {
		return fmt.Errorf("sair: %w", err)
	}
	return nil
}

func (s *Servico) Autenticar(ctx context.Context, acesso string) (uuid.UUID, error) {
	var id uuid.UUID
	err := s.pool.QueryRow(ctx, `SELECT usuario_id FROM sessoes
		WHERE acesso_hash = $1 AND acesso_expira > $2 AND revogada_em IS NULL AND substituida_em IS NULL`,
		hashToken(acesso), s.agora().UTC()).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, ErrSessaoInvalida
	}
	if err != nil {
		return uuid.Nil, fmt.Errorf("autenticar: %w", err)
	}
	return id, nil
}

type chaveAcesso struct{}

func ComAcessoAtual(ctx context.Context, acesso string) context.Context {
	return context.WithValue(ctx, chaveAcesso{}, acesso)
}

func revogarSessoes(ctx context.Context, tx pgx.Tx, usuarioID uuid.UUID, agora time.Time, exceto string) error {
	_, err := tx.Exec(ctx, `UPDATE sessoes SET revogada_em = $2
		WHERE usuario_id = $1 AND revogada_em IS NULL
		AND ($3::bytea IS NULL OR familia IS DISTINCT FROM (SELECT familia FROM sessoes WHERE acesso_hash = $3 AND usuario_id = $1))`,
		usuarioID, agora, hashOuNulo(exceto))
	if err != nil {
		return fmt.Errorf("revogar sessões: %w", err)
	}
	return nil
}

func hashOuNulo(t string) []byte {
	if t == "" {
		return nil
	}
	return hashToken(t)
}
