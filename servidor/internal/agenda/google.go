package agenda

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"time"

	"github.com/turos22/Dion/servidor/internal/datas"
	"golang.org/x/oauth2"
)

type Evento struct {
	ID, Titulo, Descricao string
	DiaInteiro            bool
	Data, DataFim         datas.Data
	Inicio, Fim           time.Time
	Fuso                  string
	LembreteMin           *int
}

type ClienteAgenda interface {
	CriarAgenda(ctx context.Context, tok *oauth2.Token, nome, fuso string) (string, error)
	SalvarEvento(ctx context.Context, tok *oauth2.Token, agendaID string, e Evento) error
	ExcluirEvento(ctx context.Context, tok *oauth2.Token, agendaID, eventoID string) error
	Revogar(ctx context.Context, tok *oauth2.Token) error
}

var (
	ErrAgendaSumiu    = errors.New("agenda não encontrada")
	ErrAcessoRevogado = errors.New("acesso revogado")
)

const BaseGoogle = "https://www.googleapis.com/calendar/v3"

type clienteGoogle struct {
	cfg        *oauth2.Config
	base       string
	urlRevogar string
}

func NovoClienteGoogle(cfg *oauth2.Config, base string) ClienteAgenda {
	return &clienteGoogle{cfg: cfg, base: base, urlRevogar: "https://oauth2.googleapis.com/revoke"}
}

type erroStatus struct {
	status int
	motivo string
}

func (e erroStatus) Error() string {
	if e.motivo == "" {
		return fmt.Sprintf("google respondeu status %d", e.status)
	}
	return fmt.Sprintf("google respondeu status %d: %s", e.status, e.motivo)
}

// limiteMotivo corta a mensagem do Google para não inflar logs e a situação mostrada ao usuário.
const limiteMotivo = 200

// motivoGoogle extrai error.message e error.errors[].reason do corpo de erro do Google.
// Só esses campos entram no erro; o corpo bruto nunca, para não arrastar tokens ou dados.
func motivoGoogle(corpo io.Reader) string {
	var r struct {
		Error struct {
			Message string `json:"message"`
			Errors  []struct {
				Reason string `json:"reason"`
			} `json:"errors"`
		} `json:"error"`
	}
	if err := json.NewDecoder(io.LimitReader(corpo, 64<<10)).Decode(&r); err != nil {
		return ""
	}
	m := r.Error.Message
	if len(r.Error.Errors) > 0 && r.Error.Errors[0].Reason != "" {
		if m != "" {
			m += " "
		}
		m += "(" + r.Error.Errors[0].Reason + ")"
	}
	if runas := []rune(m); len(runas) > limiteMotivo {
		m = string(runas[:limiteMotivo]) + "…"
	}
	return m
}

func (c *clienteGoogle) chamar(ctx context.Context, tok *oauth2.Token, metodo, caminho string, corpo, saida any) error {
	var leitor io.Reader
	if corpo != nil {
		b, err := json.Marshal(corpo)
		if err != nil {
			return err
		}
		leitor = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, metodo, c.base+caminho, leitor)
	if err != nil {
		return err
	}
	if corpo != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	resp, err := c.cfg.Client(ctx, tok).Do(req)
	if err != nil {
		var re *oauth2.RetrieveError
		if errors.As(err, &re) {
			if re.ErrorCode == "invalid_grant" {
				return ErrAcessoRevogado
			}
			return fmt.Errorf("renovar token: status %d", re.Response.StatusCode)
		}
		return fmt.Errorf("chamar google: %w", semURL(err))
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusUnauthorized {
		return ErrAcessoRevogado
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		motivo := motivoGoogle(resp.Body)
		_, _ = io.Copy(io.Discard, resp.Body)
		return erroStatus{status: resp.StatusCode, motivo: motivo}
	}
	if saida != nil {
		return json.NewDecoder(resp.Body).Decode(saida)
	}
	return nil
}

func semURL(err error) error {
	var ue *url.Error
	if errors.As(err, &ue) {
		return ue.Err
	}
	return err
}

func status(err error) int {
	var e erroStatus
	if errors.As(err, &e) {
		return e.status
	}
	return 0
}

func (c *clienteGoogle) CriarAgenda(ctx context.Context, tok *oauth2.Token, nome, fuso string) (string, error) {
	var r struct {
		ID string `json:"id"`
	}
	if err := c.chamar(ctx, tok, "POST", "/calendars", map[string]string{"summary": nome, "timeZone": fuso}, &r); err != nil {
		return "", err
	}
	if r.ID == "" {
		return "", errors.New("google não devolveu o id da agenda")
	}
	return r.ID, nil
}

type momento struct {
	Date     string `json:"date,omitempty"`
	DateTime string `json:"dateTime,omitempty"`
	TimeZone string `json:"timeZone,omitempty"`
}

type aviso struct {
	Method  string `json:"method"`
	Minutes int    `json:"minutes"`
}

type corpoEvento struct {
	ID          string  `json:"id"`
	Summary     string  `json:"summary"`
	Description string  `json:"description"`
	Start       momento `json:"start"`
	End         momento `json:"end"`
	Reminders   struct {
		UseDefault bool    `json:"useDefault"`
		Overrides  []aviso `json:"overrides"`
	} `json:"reminders"`
}

func corpoDe(e Evento) corpoEvento {
	c := corpoEvento{ID: e.ID, Summary: e.Titulo, Description: e.Descricao}
	if e.DiaInteiro {
		c.Start = momento{Date: e.Data.String()}
		c.End = momento{Date: e.DataFim.Somar(1).String()}
	} else {
		loc, err := time.LoadLocation(e.Fuso)
		if err != nil {
			loc = time.UTC
		}
		c.Start = momento{DateTime: e.Inicio.In(loc).Format(time.RFC3339), TimeZone: e.Fuso}
		c.End = momento{DateTime: e.Fim.In(loc).Format(time.RFC3339), TimeZone: e.Fuso}
	}
	c.Reminders.Overrides = []aviso{}
	if e.LembreteMin != nil {
		c.Reminders.Overrides = append(c.Reminders.Overrides, aviso{"popup", *e.LembreteMin})
	}
	return c
}

func (c *clienteGoogle) SalvarEvento(ctx context.Context, tok *oauth2.Token, agendaID string, e Evento) error {
	base := "/calendars/" + url.PathEscape(agendaID) + "/events"
	corpo := corpoDe(e)
	err := c.chamar(ctx, tok, "POST", base, corpo, nil)
	if status(err) == http.StatusConflict {
		err = c.chamar(ctx, tok, "PUT", base+"/"+url.PathEscape(e.ID), corpo, nil)
	}
	if status(err) == http.StatusNotFound {
		return ErrAgendaSumiu
	}
	return err
}

func (c *clienteGoogle) ExcluirEvento(ctx context.Context, tok *oauth2.Token, agendaID, eventoID string) error {
	err := c.chamar(ctx, tok, "DELETE", "/calendars/"+url.PathEscape(agendaID)+"/events/"+url.PathEscape(eventoID), nil, nil)
	if s := status(err); s == http.StatusNotFound || s == http.StatusGone {
		return nil
	}
	return err
}

func (c *clienteGoogle) Revogar(ctx context.Context, tok *oauth2.Token) error {
	req, err := http.NewRequestWithContext(ctx, "POST", c.urlRevogar,
		bytes.NewBufferString(url.Values{"token": {tok.RefreshToken}}.Encode()))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return fmt.Errorf("revogar: %w", semURL(err))
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return erroStatus{status: resp.StatusCode}
	}
	return nil
}
