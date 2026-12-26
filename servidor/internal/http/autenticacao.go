package http

import (
	"context"
	"net"
	"net/http"
	"strings"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/contas"
)

const limiteCorpo = 1 << 20

type chaveUsuario struct{}
type chaveIP struct{}

func UsuarioDe(ctx context.Context) uuid.UUID {
	id, _ := ctx.Value(chaveUsuario{}).(uuid.UUID)
	return id
}

func ipDe(ctx context.Context) string {
	ip, _ := ctx.Value(chaveIP{}).(string)
	return ip
}

func rotaPublica(caminho string) bool {
	if caminho == prefixoAPI+"/saude" || caminho == prefixoAPI+"/integracoes/google/retorno" {
		return true
	}
	return strings.HasPrefix(caminho, prefixoAPI+"/auth/") && caminho != prefixoAPI+"/auth/senha/trocar"
}

// ipCliente assume um único proxy confiável: usa o último salto do X-Forwarded-For.
func ipCliente(r *http.Request, atrasDeProxy bool) string {
	if atrasDeProxy {
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			partes := strings.Split(xff, ",")
			if ip := strings.TrimSpace(partes[len(partes)-1]); ip != "" {
				return ip
			}
		}
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return host
}

func borda(s *contas.Servico, atrasDeProxy bool, proximo http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, limiteCorpo)
		ctx := context.WithValue(r.Context(), chaveIP{}, ipCliente(r, atrasDeProxy))
		if !rotaPublica(r.URL.Path) {
			acesso, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
			acesso = strings.TrimSpace(acesso)
			if !ok || acesso == "" {
				escreverErro(w, r, errNaoAutenticado)
				return
			}
			id, err := s.Autenticar(ctx, acesso)
			if err != nil {
				escreverErro(w, r, err)
				return
			}
			ctx = context.WithValue(contas.ComAcessoAtual(ctx, acesso), chaveUsuario{}, id)
		}
		proximo.ServeHTTP(w, r.WithContext(ctx))
	})
}
