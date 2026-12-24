package email

import (
	"context"
	"log/slog"
	"strings"
)

type descartar struct{ log *slog.Logger }

func NovoDescartar(log *slog.Logger) Remetente { return &descartar{log: log} }

func (d *descartar) Enviar(_ context.Context, m Mensagem) error {
	dominio := ""
	if i := strings.LastIndex(m.Para, "@"); i >= 0 {
		dominio = m.Para[i+1:]
	}
	d.log.Warn("e-mail descartado: SMTP não configurado", "dominio", dominio)
	return nil
}
