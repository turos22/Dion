package ia

import "errors"

// ErrTeto: o custo estimado do mês já passou do teto configurado.
var ErrTeto = errors.New("limite mensal da IA atingido")

// Preços do Claude Opus 5.5 em US$ por milhão de tokens. A escrita de cache (5 min) custa 1,25× a entrada.
const (
	precoEntrada      = 4.0
	precoSaida        = 20.0
	precoCacheLeitura = 0.20
	precoCacheEscrita = 5.0
)

// Custo estimado de uma chamada, em US$.
func Custo(u Uso) float64 {
	return (float64(u.Entrada)*precoEntrada + float64(u.Saida)*precoSaida +
		float64(u.CacheLeitura)*precoCacheLeitura + float64(u.CacheEscrita)*precoCacheEscrita) / 1e6
}
