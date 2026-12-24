package http

import (
	"net/http"
	"slices"
)

func cors(origens []string, proximo http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origem := r.Header.Get("Origin")
		if origem == "" {
			proximo.ServeHTTP(w, r)
			return
		}
		permitida := slices.Contains(origens, origem)
		if r.Method == http.MethodOptions {
			if !permitida {
				w.WriteHeader(http.StatusForbidden)
				return
			}
			definirCORS(w, origem)
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, Idempotency-Key")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE")
			w.Header().Set("Access-Control-Max-Age", "600")
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if permitida {
			definirCORS(w, origem)
		}
		proximo.ServeHTTP(w, r)
	})
}

func definirCORS(w http.ResponseWriter, origem string) {
	w.Header().Set("Access-Control-Allow-Origin", origem)
	w.Header().Add("Vary", "Origin")
}
