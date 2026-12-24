package email

import (
	"context"
	"crypto/tls"
	"fmt"
	"mime"
	"net"
	"net/smtp"
	"strconv"
	"strings"
	"sync"
)

type Mensagem struct {
	Para, Assunto, Corpo string
}

type Remetente interface {
	Enviar(ctx context.Context, m Mensagem) error
}

type smtpRemetente struct {
	host           string
	porta          int
	usuario, senha string
	de             string
}

func NovoSMTP(host string, porta int, usuario, senha, de string) Remetente {
	return &smtpRemetente{host: host, porta: porta, usuario: usuario, senha: senha, de: de}
}

func semQuebra(s string) bool { return !strings.ContainsAny(s, "\r\n") }

func (r *smtpRemetente) Enviar(ctx context.Context, m Mensagem) error {
	if !semQuebra(m.Para) || !semQuebra(m.Assunto) {
		return fmt.Errorf("enviar e-mail: cabeçalho inválido")
	}
	var d net.Dialer
	conexao, err := d.DialContext(ctx, "tcp", net.JoinHostPort(r.host, strconv.Itoa(r.porta)))
	if err != nil {
		return fmt.Errorf("conectar smtp: %w", err)
	}
	if prazo, ok := ctx.Deadline(); ok {
		_ = conexao.SetDeadline(prazo)
	}
	c, err := smtp.NewClient(conexao, r.host)
	if err != nil {
		conexao.Close()
		return fmt.Errorf("cliente smtp: %w", err)
	}
	defer c.Close()
	if err := c.StartTLS(&tls.Config{ServerName: r.host, MinVersion: tls.VersionTLS12}); err != nil {
		return fmt.Errorf("starttls: %w", err)
	}
	if r.usuario != "" {
		if err := c.Auth(smtp.PlainAuth("", r.usuario, r.senha, r.host)); err != nil {
			return fmt.Errorf("autenticar smtp: %w", err)
		}
	}
	if err := c.Mail(r.de); err != nil {
		return fmt.Errorf("smtp mail: %w", err)
	}
	if err := c.Rcpt(m.Para); err != nil {
		return fmt.Errorf("smtp rcpt: %w", err)
	}
	w, err := c.Data()
	if err != nil {
		return fmt.Errorf("smtp data: %w", err)
	}
	corpo := strings.ReplaceAll(strings.ReplaceAll(m.Corpo, "\r\n", "\n"), "\n", "\r\n")
	texto := "From: " + r.de + "\r\n" +
		"To: " + m.Para + "\r\n" +
		"Subject: " + mime.QEncoding.Encode("utf-8", m.Assunto) + "\r\n" +
		"MIME-Version: 1.0\r\n" +
		"Content-Type: text/plain; charset=utf-8\r\n" +
		"Content-Transfer-Encoding: 8bit\r\n\r\n" + corpo
	if _, err := w.Write([]byte(texto)); err != nil {
		return fmt.Errorf("smtp escrever: %w", err)
	}
	if err := w.Close(); err != nil {
		return fmt.Errorf("smtp fechar: %w", err)
	}
	return c.Quit()
}

type Falso struct {
	mu       sync.Mutex
	Enviadas []Mensagem
}

func (f *Falso) Enviar(_ context.Context, m Mensagem) error {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.Enviadas = append(f.Enviadas, m)
	return nil
}
