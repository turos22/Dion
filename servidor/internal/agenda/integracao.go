package agenda

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/config"
	"github.com/turos22/Dion/servidor/internal/cripto"
	"golang.org/x/oauth2"
)

const (
	EscopoAgenda   = "https://www.googleapis.com/auth/calendar.app.created"
	NomeAgenda     = "Dion"
	validadeEstado = 10 * time.Minute
	voltaApp       = "dion://integracoes"
)

var (
	ErrEstadoInvalido = errors.New("estado OAuth inválido ou expirado")
	ErrVoltaInvalida  = errors.New("endereço de volta inválido")
	ErrNaoConfigurada = errors.New("integração com o Google Agenda não configurada")
	ErrSemRefresh     = errors.New("o Google não devolveu refresh token")
)

type Situacao struct {
	Configurada, Conectada, Revogada bool
	UltimoEnvio                      *time.Time
	UltimoErro                       *string
}

type Integracao struct {
	pool       *pgxpool.Pool
	cifra      *cripto.Cifra
	oauth      *oauth2.Config
	cliente    ClienteAgenda
	agora      func() time.Time
	urlPublica string
	cutucar    func(uuid.UUID)
}

func ConfigOAuth(cfg *config.GoogleAgenda, urlPublica string) *oauth2.Config {
	return &oauth2.Config{
		ClientID: cfg.ClientID, ClientSecret: cfg.ClientSecret,
		RedirectURL: urlPublica + "/api/v1/integracoes/google/retorno",
		Scopes:      []string{EscopoAgenda},
		Endpoint: oauth2.Endpoint{
			AuthURL:   "https://accounts.google.com/o/oauth2/auth",
			TokenURL:  "https://oauth2.googleapis.com/token",
			AuthStyle: oauth2.AuthStyleInParams,
		},
	}
}

// NovaIntegracao com cfg nil devolve a integração desligada; a chave já foi validada pela config.
func NovaIntegracao(pool *pgxpool.Pool, cfg *config.GoogleAgenda, urlPublica string, cliente ClienteAgenda, agora func() time.Time) *Integracao {
	i := &Integracao{pool: pool, cliente: cliente, agora: agora, urlPublica: urlPublica, cutucar: func(uuid.UUID) {}}
	if cfg != nil {
		c, err := cripto.Novo(cfg.Chave)
		if err != nil {
			panic(err)
		}
		i.cifra = c
		i.oauth = ConfigOAuth(cfg, urlPublica)
	}
	return i
}

func (i *Integracao) Configurada() bool { return i.cifra != nil }

func (i *Integracao) AoConectar(f func(uuid.UUID)) { i.cutucar = f }

func (i *Integracao) URLAutorizacao(ctx context.Context, usuarioID uuid.UUID, volta string) (string, error) {
	if !i.Configurada() {
		return "", ErrNaoConfigurada
	}
	if volta != i.urlPublica+"/configuracoes" && volta != voltaApp {
		return "", ErrVoltaInvalida
	}
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	estado := base64.RawURLEncoding.EncodeToString(b)
	agora := i.agora()
	if _, err := i.pool.Exec(ctx, `DELETE FROM google_estados_oauth WHERE expira_em < $1`, agora); err != nil {
		return "", err
	}
	if _, err := i.pool.Exec(ctx, `INSERT INTO google_estados_oauth (estado, usuario_id, volta, expira_em) VALUES ($1, $2, $3, $4)`,
		estado, usuarioID, volta, agora.Add(validadeEstado)); err != nil {
		return "", err
	}
	return i.oauth.AuthCodeURL(estado, oauth2.AccessTypeOffline, oauth2.SetAuthURLParam("prompt", "consent")), nil
}

func (i *Integracao) consumirEstado(ctx context.Context, estado string) (uuid.UUID, string, error) {
	var u uuid.UUID
	var volta string
	var expira time.Time
	err := i.pool.QueryRow(ctx, `DELETE FROM google_estados_oauth WHERE estado = $1 RETURNING usuario_id, volta, expira_em`, estado).
		Scan(&u, &volta, &expira)
	if errors.Is(err, pgx.ErrNoRows) {
		return uuid.Nil, "", ErrEstadoInvalido
	}
	if err != nil {
		return uuid.Nil, "", err
	}
	if !i.agora().Before(expira) {
		return uuid.Nil, "", ErrEstadoInvalido
	}
	return u, volta, nil
}

// Cancelar consome o estado quando o usuário negou o acesso e devolve para onde voltar.
func (i *Integracao) Cancelar(ctx context.Context, estado string) (string, error) {
	if !i.Configurada() {
		return "", ErrNaoConfigurada
	}
	_, volta, err := i.consumirEstado(ctx, estado)
	return volta, err
}

func (i *Integracao) Retorno(ctx context.Context, code, estado string) (string, error) {
	if !i.Configurada() {
		return "", ErrNaoConfigurada
	}
	u, volta, err := i.consumirEstado(ctx, estado)
	if err != nil {
		return "", err
	}
	if err := i.conectar(ctx, u, code); err != nil {
		return volta, err
	}
	i.cutucar(u)
	return volta, nil
}

func (i *Integracao) conectar(ctx context.Context, u uuid.UUID, code string) error {
	tok, err := i.oauth.Exchange(ctx, code)
	if err != nil {
		var re *oauth2.RetrieveError
		if errors.As(err, &re) {
			return fmt.Errorf("trocar código: %s", re.ErrorCode)
		}
		return errors.New("trocar código: falha de comunicação")
	}
	if tok.RefreshToken == "" {
		return ErrSemRefresh
	}
	var fuso string
	if err := i.pool.QueryRow(ctx, `SELECT fuso FROM usuarios WHERE id = $1`, u).Scan(&fuso); err != nil {
		return err
	}
	agenda, err := i.cliente.CriarAgenda(ctx, tok, NomeAgenda, fuso)
	if err != nil {
		return fmt.Errorf("criar agenda: %w", err)
	}
	cifrado, err := i.cifra.Cifrar([]byte(tok.RefreshToken))
	if err != nil {
		return err
	}
	err = pgx.BeginFunc(ctx, i.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `INSERT INTO integracoes_google (usuario_id, token_cifrado, agenda_id, estado, criada_em)
			VALUES ($1, $2, $3, 'ativa', $4)
			ON CONFLICT (usuario_id) DO UPDATE SET token_cifrado = EXCLUDED.token_cifrado, agenda_id = EXCLUDED.agenda_id,
			estado = 'ativa', ultimo_envio = NULL, ultimo_erro = NULL, falhas = 0, proxima_tentativa = NULL`,
			u, cifrado, agenda, i.agora()); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `DELETE FROM google_eventos WHERE usuario_id = $1`, u)
		return err
	})
	return err
}

func (i *Integracao) Situacao(ctx context.Context, usuarioID uuid.UUID) (Situacao, error) {
	s := Situacao{Configurada: i.Configurada()}
	var estado string
	err := i.pool.QueryRow(ctx, `SELECT estado, ultimo_envio, ultimo_erro FROM integracoes_google WHERE usuario_id = $1`, usuarioID).
		Scan(&estado, &s.UltimoEnvio, &s.UltimoErro)
	if errors.Is(err, pgx.ErrNoRows) {
		return s, nil
	}
	if err != nil {
		return s, err
	}
	s.Conectada, s.Revogada = estado == "ativa", estado == "revogada"
	return s, nil
}

// credenciais devolve o token (só refresh) e a agenda de uma integração ativa.
func (i *Integracao) credenciais(ctx context.Context, usuarioID uuid.UUID) (*oauth2.Token, string, error) {
	var cifrado []byte
	var agenda *string
	err := i.pool.QueryRow(ctx, `SELECT token_cifrado, agenda_id FROM integracoes_google WHERE usuario_id = $1 AND estado = 'ativa'`, usuarioID).
		Scan(&cifrado, &agenda)
	if err != nil {
		return nil, "", err
	}
	texto, err := i.cifra.Decifrar(cifrado)
	if err != nil {
		return nil, "", errors.New("token cifrado ilegível")
	}
	ag := ""
	if agenda != nil {
		ag = *agenda
	}
	return &oauth2.Token{RefreshToken: string(texto)}, ag, nil
}

func (i *Integracao) Desconectar(ctx context.Context, usuarioID uuid.UUID) error {
	if i.Configurada() {
		var cifrado []byte
		err := i.pool.QueryRow(ctx, `SELECT token_cifrado FROM integracoes_google WHERE usuario_id = $1`, usuarioID).Scan(&cifrado)
		if err == nil {
			if texto, err := i.cifra.Decifrar(cifrado); err == nil {
				_ = i.cliente.Revogar(ctx, &oauth2.Token{RefreshToken: string(texto)})
			}
		} else if !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
	}
	return pgx.BeginFunc(ctx, i.pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `DELETE FROM integracoes_google WHERE usuario_id = $1`, usuarioID); err != nil {
			return err
		}
		_, err := tx.Exec(ctx, `DELETE FROM google_eventos WHERE usuario_id = $1`, usuarioID)
		return err
	})
}
