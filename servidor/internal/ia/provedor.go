package ia

// Uso são os tokens de uma chamada ao provedor.
type Uso struct {
	Entrada, Saida, CacheLeitura, CacheEscrita int64
}
