package tarefas

import (
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/turos22/Dion/servidor/internal/datas"
)

type Prioridade string

const (
	PrioridadeBaixa   Prioridade = "baixa"
	PrioridadeMedia   Prioridade = "media"
	PrioridadeAlta    Prioridade = "alta"
	PrioridadeUrgente Prioridade = "urgente"
)

type DestinoLembrete string

const (
	DestinoApp    DestinoLembrete = "app"
	DestinoGoogle DestinoLembrete = "google"
	DestinoAmbos  DestinoLembrete = "ambos"
)

func (d DestinoLembrete) valido() bool {
	switch d {
	case DestinoApp, DestinoGoogle, DestinoAmbos:
		return true
	}
	return false
}

func (p Prioridade) valida() bool {
	switch p {
	case PrioridadeBaixa, PrioridadeMedia, PrioridadeAlta, PrioridadeUrgente:
		return true
	}
	return false
}

var (
	ErrNaoEncontrado         = errors.New("tarefa não encontrada")
	ErrCiclo                 = errors.New("a tarefa não pode ficar dentro de si mesma ou de um descendente")
	ErrSetorObrigatorio      = errors.New("tarefa raiz exige setor")
	ErrSetorArquivado        = errors.New("setor arquivado")
	ErrSetorDivergente       = errors.New("o setor do filho difere do setor do pai")
	ErrRecorrenteSemFilhos   = errors.New("tarefa recorrente não pode ter filhos")
	ErrValidacao             = errors.New("dados inválidos")
	ErrNaoRecorrente         = errors.New("a tarefa não é recorrente")
	ErrOcorrenciaInexistente = errors.New("a data não é uma ocorrência da recorrência")
)

type Janela struct {
	DiasSemana  []time.Weekday
	Inicio, Fim datas.HoraDoDia
}

type Meta struct {
	ID    uuid.UUID
	Texto string
	Feita bool
}

type EntradaTarefa struct {
	SetorID              *uuid.UUID
	PaiID                *uuid.UUID
	Nome, Descricao      string
	Prioridade           Prioridade
	OrigemID             *uuid.UUID
	CategoriaIDs         []uuid.UUID
	Motivo, Como, Porque string
	Inicio, Fim          *time.Time
	InicioDia, FimDia    *datas.Data
	DiaInteiro           bool
	DatasFixas           bool
	Janelas              []Janela
	Recorrencia          *Regra
	Metas                []Meta
	ProgressoManual      *int
	LembreteMinutosAntes *int
	LembreteDestino      DestinoLembrete
}

type Tarefa struct {
	ID                   uuid.UUID
	Codigo               string
	SetorID              uuid.UUID
	PaiID                *uuid.UUID
	Nome, Descricao      string
	Prioridade           Prioridade
	OrigemID             *uuid.UUID
	CategoriaIDs         []uuid.UUID
	Motivo, Como, Porque string
	Inicio, Fim          *time.Time
	InicioDia, FimDia    *datas.Data
	DiaInteiro           bool
	DatasFixas           bool
	Janelas              []Janela
	Recorrencia          *Regra
	Metas                []Meta
	ProgressoManual      *int
	LembreteMinutosAntes *int
	LembreteDestino      DestinoLembrete
	Estado               Estado
	PeriodoEfetivo       Periodo
	Progresso            int
	TemFilhos            bool
	CriadaEm, AlteradaEm time.Time
	ConcluidaEm          *time.Time
}

type NoArvore struct {
	Tarefa
	Filhos []NoArvore
}

type EdicaoTarefa struct {
	Nome, Descricao      *string
	Prioridade           *Prioridade
	OrigemID             **uuid.UUID
	CategoriaIDs         *[]uuid.UUID
	Motivo, Como, Porque *string
	Inicio, Fim          **time.Time
	InicioDia, FimDia    **datas.Data
	DiaInteiro           *bool
	DatasFixas           *bool
	Janelas              *[]Janela
	Recorrencia          **Regra
	Metas                *[]Meta
	ProgressoManual      **int
	LembreteMinutosAntes **int
	LembreteDestino      *DestinoLembrete
}

type Ajuste struct {
	TarefaID        uuid.UUID
	Codigo, Nome    string
	Atual, Ajustado Periodo
}

type ErrConflitoPeriodo struct{ Afetadas []Ajuste }

func (ErrConflitoPeriodo) Error() string {
	return "o novo período deixa tarefas descendentes de fora; confirme para ajustá-las"
}

type ErrFilhosAbertos struct{ Quantidade int }

func (e ErrFilhosAbertos) Error() string {
	return fmt.Sprintf("a tarefa tem %d descendentes abertos; confirme para concluí-los", e.Quantidade)
}

type EstadoOcorrencia string

const (
	OcorrenciaFeita    EstadoOcorrencia = "feita"
	OcorrenciaPulada   EstadoOcorrencia = "pulada"
	OcorrenciaPendente EstadoOcorrencia = "pendente"
)
