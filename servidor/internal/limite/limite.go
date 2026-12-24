package limite

import (
	"sync"
	"time"
)

type janelaAtual struct {
	inicio time.Time
	usos   int
}

type Limitador struct {
	mu     sync.Mutex
	max    int
	janela time.Duration
	agora  func() time.Time
	chaves map[string]*janelaAtual
}

func Novo(max int, janela time.Duration, agora func() time.Time) *Limitador {
	return &Limitador{max: max, janela: janela, agora: agora, chaves: map[string]*janelaAtual{}}
}

func (l *Limitador) Permitir(chave string) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	agora := l.agora()
	if len(l.chaves) > 10000 {
		for k, j := range l.chaves {
			if agora.Sub(j.inicio) >= l.janela {
				delete(l.chaves, k)
			}
		}
	}
	j, ok := l.chaves[chave]
	if !ok || agora.Sub(j.inicio) >= l.janela {
		l.chaves[chave] = &janelaAtual{inicio: agora, usos: 1}
		return true
	}
	if j.usos >= l.max {
		return false
	}
	j.usos++
	return true
}
