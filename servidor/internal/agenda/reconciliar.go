package agenda

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/turos22/Dion/servidor/internal/calendario"
	"github.com/turos22/Dion/servidor/internal/contas"
	"github.com/turos22/Dion/servidor/internal/datas"
	"github.com/turos22/Dion/servidor/internal/tarefas"
	"golang.org/x/oauth2"
)

const (
	diasAntes      = 7
	diasDepois     = 90
	duracaoPadrao  = 30 * time.Minute
	backoffMaximo  = 60 * time.Minute
	tamanhoMaxErro = 200
)

type Reconciliador struct {
	pool    *pgxpool.Pool
	cons    *calendario.Consulta
	integ   *Integracao
	cliente ClienteAgenda
	agora   func() time.Time

	cutucoes chan uuid.UUID
}

func NovoReconciliador(pool *pgxpool.Pool, cons *calendario.Consulta, integ *Integracao, cliente ClienteAgenda, agora func() time.Time) *Reconciliador {
	return &Reconciliador{pool: pool, cons: cons, integ: integ, cliente: cliente, agora: agora, cutucoes: make(chan uuid.UUID, 64)}
}

func idEvento(tarefaID uuid.UUID, d datas.Data) string {
	h := sha256.Sum256([]byte(tarefaID.String() + "|" + d.String()))
	return hex.EncodeToString(h[:])
}

func hashEvento(e Evento) string {
	b, _ := json.Marshal(e)
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])
}

func noDia(d datas.Data, h datas.HoraDoDia, loc *time.Location) time.Time {
	return time.Date(d.Ano, d.Mes, d.Dia, h.Hora, h.Minuto, 0, 0, loc)
}

type desejado struct {
	Evento
	dia datas.Data
}

func eventosDesejados(itens map[datas.Data][]calendario.Item, fuso string) map[string]Evento {
	r := map[string]Evento{}
	for id, d := range desejadosComDia(itens, fuso) {
		r[id] = d.Evento
	}
	return r
}

func desejadosComDia(itens map[datas.Data][]calendario.Item, fuso string) map[string]desejado {
	loc, err := time.LoadLocation(fuso)
	if err != nil {
		loc = time.UTC
	}
	r := map[string]desejado{}
	for d, lista := range itens {
		for _, it := range lista {
			if it.Ocorrencia != nil && *it.Ocorrencia != tarefas.OcorrenciaPendente {
				continue
			}
			e := Evento{ID: idEvento(it.TarefaID, d), Titulo: it.Nome, Fuso: fuso,
				Descricao: strings.Join(append([]string{it.SetorNome}, it.Caminho...), " › ") + "\n" + it.Codigo}
			switch {
			case it.Hora != nil && it.HoraFim != nil && noDia(d, *it.HoraFim, loc).After(noDia(d, *it.Hora, loc)):
				e.Inicio, e.Fim = noDia(d, *it.Hora, loc), noDia(d, *it.HoraFim, loc)
			case it.Hora != nil:
				e.Inicio = noDia(d, *it.Hora, loc)
				e.Fim = e.Inicio.Add(duracaoPadrao)
			case it.HoraFim != nil:
				e.Fim = noDia(d, *it.HoraFim, loc)
				e.Inicio = e.Fim.Add(-duracaoPadrao)
			default:
				e.DiaInteiro, e.Data, e.DataFim = true, d, d
			}
			if it.Lembrete != nil && (it.LembreteDestino == tarefas.DestinoGoogle || it.LembreteDestino == tarefas.DestinoAmbos) {
				m := *it.Lembrete
				e.LembreteMin = &m
			}
			r[e.ID] = desejado{e, d}
		}
	}
	return r
}

func mensagemCurta(err error) string {
	m := err.Error()
	if len(m) > tamanhoMaxErro {
		m = m[:tamanhoMaxErro]
	}
	return m
}

// Reconciliar alinha a agenda do Google com as tarefas do usuário; sem integração ativa ou com outra
// reconciliação em curso, não faz nada.
func (r *Reconciliador) Reconciliar(ctx context.Context, usuarioID uuid.UUID) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	var travou bool
	if err := tx.QueryRow(ctx, `SELECT pg_try_advisory_xact_lock(hashtext('dion-agenda:' || $1::text))`, usuarioID).Scan(&travou); err != nil {
		return err
	}
	if !travou {
		return nil
	}
	var cifrado []byte
	var agenda *string
	err = tx.QueryRow(ctx, `SELECT token_cifrado, agenda_id FROM integracoes_google WHERE usuario_id = $1 AND estado = 'ativa'`, usuarioID).
		Scan(&cifrado, &agenda)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	texto, err := r.integ.cifra.Decifrar(cifrado)
	if err != nil {
		return errors.New("token cifrado ilegível")
	}
	tok := &oauth2.Token{RefreshToken: string(texto)}
	ag := ""
	if agenda != nil {
		ag = *agenda
	}

	erro := r.aplicar(ctx, tx, usuarioID, tok, ag)
	if errors.Is(erro, ErrAgendaSumiu) {
		erro = r.recriar(ctx, tx, usuarioID, tok)
		if erro == nil {
			erro = r.aplicar(ctx, tx, usuarioID, tok, r.agendaAtual(ctx, tx, usuarioID))
		}
	}
	agora := r.agora()
	switch {
	case erro == nil:
		_, err = tx.Exec(ctx, `UPDATE integracoes_google SET ultimo_envio = $2, falhas = 0, ultimo_erro = NULL, proxima_tentativa = NULL
			WHERE usuario_id = $1`, usuarioID, agora)
	case errors.Is(erro, ErrAcessoRevogado):
		_, err = tx.Exec(ctx, `UPDATE integracoes_google SET estado = 'revogada', ultimo_erro = $2, proxima_tentativa = NULL
			WHERE usuario_id = $1`, usuarioID, mensagemCurta(erro))
	default:
		_, err = tx.Exec(ctx, `UPDATE integracoes_google SET falhas = falhas + 1, ultimo_erro = $2,
			proxima_tentativa = $3::timestamptz + least(power(2, falhas + 1) * interval '1 minute', $4::interval)
			WHERE usuario_id = $1`, usuarioID, mensagemCurta(erro), agora, backoffMaximo)
	}
	if err != nil {
		return err
	}
	if err := tx.Commit(ctx); err != nil {
		return err
	}
	return erro
}

func (r *Reconciliador) agendaAtual(ctx context.Context, tx pgx.Tx, usuarioID uuid.UUID) string {
	var ag string
	_ = tx.QueryRow(ctx, `SELECT coalesce(agenda_id, '') FROM integracoes_google WHERE usuario_id = $1`, usuarioID).Scan(&ag)
	return ag
}

func (r *Reconciliador) recriar(ctx context.Context, tx pgx.Tx, usuarioID uuid.UUID, tok *oauth2.Token) error {
	loc, err := contas.Fuso(ctx, r.pool, usuarioID)
	if err != nil {
		return err
	}
	ag, err := r.cliente.CriarAgenda(ctx, tok, NomeAgenda, loc.String())
	if err != nil {
		return fmt.Errorf("recriar agenda: %w", err)
	}
	if _, err := tx.Exec(ctx, `UPDATE integracoes_google SET agenda_id = $2 WHERE usuario_id = $1`, usuarioID, ag); err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `DELETE FROM google_eventos WHERE usuario_id = $1`, usuarioID)
	return err
}

func (r *Reconciliador) aplicar(ctx context.Context, tx pgx.Tx, usuarioID uuid.UUID, tok *oauth2.Token, agenda string) error {
	if agenda == "" {
		return ErrAgendaSumiu
	}
	loc, err := contas.Fuso(ctx, r.pool, usuarioID)
	if err != nil {
		return err
	}
	hoje := datas.DeInstante(r.agora(), loc)
	de, ate := hoje.Somar(-diasAntes), hoje.Somar(diasDepois)
	itens, loc, err := r.cons.Intervalo(ctx, usuarioID, de, ate)
	if err != nil {
		return err
	}
	desejados := desejadosComDia(itens, loc.String())

	linhas, err := tx.Query(ctx, `SELECT evento_id, hash, data FROM google_eventos WHERE usuario_id = $1`, usuarioID)
	if err != nil {
		return err
	}
	type local struct {
		hash string
		dia  time.Time
	}
	locais := map[string]local{}
	for linhas.Next() {
		var id string
		var l local
		if err := linhas.Scan(&id, &l.hash, &l.dia); err != nil {
			linhas.Close()
			return err
		}
		locais[id] = l
	}
	linhas.Close()
	if err := linhas.Err(); err != nil {
		return err
	}

	for id, d := range desejados {
		h := hashEvento(d.Evento)
		if l, ok := locais[id]; ok && l.hash == h {
			continue
		}
		if err := r.cliente.SalvarEvento(ctx, tok, agenda, d.Evento); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `INSERT INTO google_eventos (usuario_id, evento_id, hash, data) VALUES ($1, $2, $3, $4)
			ON CONFLICT (usuario_id, evento_id) DO UPDATE SET hash = EXCLUDED.hash, data = EXCLUDED.data`,
			usuarioID, id, h, d.dia.String()); err != nil {
			return err
		}
	}
	for id, l := range locais {
		if _, ok := desejados[id]; ok {
			continue
		}
		dia := datas.Data{Ano: l.dia.Year(), Mes: l.dia.Month(), Dia: l.dia.Day()}
		if dia.Antes(de) || ate.Antes(dia) {
			continue
		}
		if err := r.cliente.ExcluirEvento(ctx, tok, agenda, id); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `DELETE FROM google_eventos WHERE usuario_id = $1 AND evento_id = $2`, usuarioID, id); err != nil {
			return err
		}
	}
	return nil
}
