package contas

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/email"
	"github.com/turos22/Dion/servidor/internal/limite"
)

var (
	ErrDuplicado        = errors.New("e-mail já cadastrado")
	ErrCredenciais      = errors.New("credenciais inválidas")
	ErrLimiteTentativas = errors.New("limite de tentativas excedido")
	ErrTokenInvalido    = errors.New("token inválido")
)

const (
	validadeDefinir   = 24 * time.Hour
	validadeRedefinir = time.Hour
	janelaLimite      = 15 * time.Minute
)

var hashFicticio = func() string {
	h, err := GerarHash("senha-ficticia-para-tempo-constante")
	if err != nil {
		panic(err)
	}
	return h
}()

type Servico struct {
	pool       *pgxpool.Pool
	remetente  email.Remetente
	urlPublica string
	agora      func() time.Time
	porEmail   *limite.Limitador
	porIP      *limite.Limitador
	log        *slog.Logger
	envios     sync.WaitGroup
}

func (s *Servico) Aguardar() { s.envios.Wait() }

func NovoServico(pool *pgxpool.Pool, remetente email.Remetente, urlPublica string, agora func() time.Time) *Servico {
	return &Servico{
		pool:       pool,
		remetente:  remetente,
		urlPublica: strings.TrimRight(urlPublica, "/"),
		agora:      agora,
		porEmail:   limite.Novo(5, janelaLimite, agora),
		porIP:      limite.Novo(20, janelaLimite, agora),
		log:        slog.Default().With("modulo", "contas"),
	}
}

func normalizar(e string) string { return strings.ToLower(strings.TrimSpace(e)) }

func (s *Servico) permitir(endereco, ip string) bool {
	okEmail := s.porEmail.Permitir(normalizar(endereco))
	okIP := s.porIP.Permitir(ip)
	return okEmail && okIP
}

func (s *Servico) link(caminho, token string) string {
	return s.urlPublica + caminho + "?token=" + url.QueryEscape(token)
}

func (s *Servico) criarTokenSenha(ctx context.Context, q interface {
	Exec(context.Context, string, ...any) (pgconn.CommandTag, error)
}, usuarioID uuid.UUID, finalidade string, validade time.Duration) (string, error) {
	token, hash, err := novoToken()
	if err != nil {
		return "", err
	}
	if _, err := q.Exec(ctx, `INSERT INTO tokens_senha (hash, usuario_id, finalidade, expira) VALUES ($1, $2, $3, $4)`,
		hash, usuarioID, finalidade, s.agora().UTC().Add(validade)); err != nil {
		return "", fmt.Errorf("criar token de senha: %w", err)
	}
	return token, nil
}

func (s *Servico) CriarConta(ctx context.Context, nome, endereco string) (uuid.UUID, error) {
	endereco = strings.TrimSpace(endereco)
	var id uuid.UUID
	var token string
	err := pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `INSERT INTO usuarios (nome, email) VALUES ($1, $2) RETURNING id`, nome, endereco).Scan(&id)
		var pg *pgconn.PgError
		if errors.As(err, &pg) && pg.Code == "23505" {
			return ErrDuplicado
		}
		if err != nil {
			return fmt.Errorf("criar conta: %w", err)
		}
		token, err = s.criarTokenSenha(ctx, tx, id, "definir", validadeDefinir)
		return err
	})
	if err != nil {
		return uuid.Nil, err
	}
	link := s.link("/definir-senha", token)
	m := email.Mensagem{
		Para:    endereco,
		Assunto: "Bem-vindo ao Dion",
		Corpo:   "Olá, " + nome + ".\n\nSua conta no Dion foi criada. Defina sua senha por este link, válido por 24 horas:\n" + link + "\n",
	}
	if err := s.remetente.Enviar(ctx, m); err != nil {
		return id, fmt.Errorf("enviar boas-vindas: %w", err)
	}
	return id, nil
}

func (s *Servico) Entrar(ctx context.Context, endereco, senha, ip string) (Sessao, error) {
	if !s.permitir(endereco, ip) {
		return Sessao{}, ErrLimiteTentativas
	}
	var id uuid.UUID
	var hash *string
	err := s.pool.QueryRow(ctx, `SELECT id, senha_hash FROM usuarios WHERE lower(email) = $1`, normalizar(endereco)).Scan(&id, &hash)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return Sessao{}, fmt.Errorf("entrar: %w", err)
	}
	if hash == nil {
		_, _ = ConferirSenha(hashFicticio, senha)
		return Sessao{}, ErrCredenciais
	}
	ok, err := ConferirSenha(*hash, senha)
	if errors.Is(err, ErrHashInvalido) {
		s.log.Error("hash de senha inválido no banco", "usuario_id", id)
		return Sessao{}, ErrCredenciais
	}
	if err != nil {
		return Sessao{}, fmt.Errorf("entrar: %w", err)
	}
	if !ok {
		return Sessao{}, ErrCredenciais
	}
	return s.novaSessao(ctx, id)
}

func (s *Servico) EsqueciSenha(ctx context.Context, endereco, ip string) error {
	if !s.permitir(endereco, ip) {
		return ErrLimiteTentativas
	}
	var id uuid.UUID
	var nome, para string
	err := s.pool.QueryRow(ctx, `SELECT id, nome, email FROM usuarios WHERE lower(email) = $1`, normalizar(endereco)).Scan(&id, &nome, &para)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("esqueci senha: %w", err)
	}
	token, err := s.criarTokenSenha(ctx, s.pool, id, "redefinir", validadeRedefinir)
	if err != nil {
		s.log.Error("falha ao criar token de redefinição", "usuario_id", id, "erro", err)
		return nil
	}
	m := email.Mensagem{
		Para:    para,
		Assunto: "Redefinição de senha do Dion",
		Corpo: "Olá, " + nome + ".\n\nRecebemos um pedido para redefinir sua senha. Use este link, válido por 1 hora:\n" +
			s.link("/redefinir-senha", token) + "\n\nSe não foi você, ignore este e-mail.\n",
	}
	s.envios.Add(1)
	go func() {
		defer s.envios.Done()
		ctxEnvio, cancelar := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
		defer cancelar()
		if err := s.remetente.Enviar(ctxEnvio, m); err != nil {
			s.log.Error("falha ao enviar e-mail de redefinição", "usuario_id", id, "erro", err)
		}
	}()
	return nil
}

func (s *Servico) DefinirSenha(ctx context.Context, token, nova string) error {
	if err := ValidarSenhaNova(nova); err != nil {
		return err
	}
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		agora := s.agora().UTC()
		var usuarioID uuid.UUID
		err := tx.QueryRow(ctx, `UPDATE tokens_senha SET usado_em = $2
			WHERE hash = $1 AND usado_em IS NULL AND expira > $2 RETURNING usuario_id`, hashToken(token), agora).Scan(&usuarioID)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrTokenInvalido
		}
		if err != nil {
			return fmt.Errorf("definir senha: %w", err)
		}
		hash, err := GerarHash(nova)
		if err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE usuarios SET senha_hash = $2 WHERE id = $1`, usuarioID, hash); err != nil {
			return fmt.Errorf("definir senha: %w", err)
		}
		if _, err := tx.Exec(ctx, `UPDATE tokens_senha SET usado_em = $2 WHERE usuario_id = $1 AND usado_em IS NULL`, usuarioID, agora); err != nil {
			return fmt.Errorf("definir senha: %w", err)
		}
		return revogarSessoes(ctx, tx, usuarioID, agora, "")
	})
}

func (s *Servico) TrocarSenha(ctx context.Context, usuarioID uuid.UUID, atual, nova string) error {
	var hash *string
	err := s.pool.QueryRow(ctx, `SELECT senha_hash FROM usuarios WHERE id = $1`, usuarioID).Scan(&hash)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNaoEncontrado
	}
	if err != nil {
		return fmt.Errorf("trocar senha: %w", err)
	}
	if hash == nil {
		_, _ = ConferirSenha(hashFicticio, atual)
		return ErrCredenciais
	}
	ok, err := ConferirSenha(*hash, atual)
	if errors.Is(err, ErrHashInvalido) {
		s.log.Error("hash de senha inválido no banco", "usuario_id", usuarioID)
		return ErrCredenciais
	}
	if err != nil {
		return fmt.Errorf("trocar senha: %w", err)
	}
	if !ok {
		return ErrCredenciais
	}
	if err := ValidarSenhaNova(nova); err != nil {
		return err
	}
	novoHash, err := GerarHash(nova)
	if err != nil {
		return err
	}
	acessoAtual, _ := ctx.Value(chaveAcesso{}).(string)
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE usuarios SET senha_hash = $2 WHERE id = $1`, usuarioID, novoHash); err != nil {
			return fmt.Errorf("trocar senha: %w", err)
		}
		agora := s.agora().UTC()
		if _, err := tx.Exec(ctx, `UPDATE tokens_senha SET usado_em = $2 WHERE usuario_id = $1 AND usado_em IS NULL`, usuarioID, agora); err != nil {
			return fmt.Errorf("trocar senha: %w", err)
		}
		return revogarSessoes(ctx, tx, usuarioID, agora, acessoAtual)
	})
}
