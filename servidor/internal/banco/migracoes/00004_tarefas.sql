-- +goose Up
CREATE TABLE tarefas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    setor_id uuid NOT NULL REFERENCES setores (id),
    pai_id uuid REFERENCES tarefas (id) ON DELETE CASCADE,
    codigo text NOT NULL,
    nome text NOT NULL,
    descricao text NOT NULL DEFAULT '',
    prioridade text NOT NULL DEFAULT 'media' CHECK (prioridade IN ('baixa', 'media', 'alta', 'urgente')),
    origem_id uuid REFERENCES origens (id) ON DELETE SET NULL,
    motivo text NOT NULL DEFAULT '',
    como text NOT NULL DEFAULT '',
    porque text NOT NULL DEFAULT '',
    inicio timestamptz,
    fim timestamptz,
    inicio_dia date,
    fim_dia date,
    dia_inteiro boolean NOT NULL DEFAULT false,
    datas_fixas boolean NOT NULL DEFAULT false,
    progresso_manual integer CHECK (progresso_manual BETWEEN 0 AND 100),
    lembrete_minutos_antes integer CHECK (lembrete_minutos_antes >= 0),
    estado text NOT NULL DEFAULT 'aberta' CHECK (estado IN ('aberta', 'concluida', 'cancelada')),
    recorrencia jsonb,
    criada_em timestamptz NOT NULL DEFAULT now(),
    alterada_em timestamptz NOT NULL DEFAULT now(),
    concluida_em timestamptz,
    UNIQUE (usuario_id, codigo),
    CHECK (
        (dia_inteiro AND inicio IS NULL AND fim IS NULL)
        OR (NOT dia_inteiro AND inicio_dia IS NULL AND fim_dia IS NULL)
    )
);
CREATE INDEX tarefas_pai ON tarefas (pai_id);
CREATE INDEX tarefas_setor ON tarefas (usuario_id, setor_id);

CREATE TABLE metas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tarefa_id uuid NOT NULL REFERENCES tarefas (id) ON DELETE CASCADE,
    ordem integer NOT NULL,
    texto text NOT NULL,
    feita boolean NOT NULL DEFAULT false
);
CREATE INDEX metas_tarefa ON metas (tarefa_id);

CREATE TABLE tarefa_categorias (
    tarefa_id uuid NOT NULL REFERENCES tarefas (id) ON DELETE CASCADE,
    categoria_id uuid NOT NULL REFERENCES categorias (id) ON DELETE CASCADE,
    PRIMARY KEY (tarefa_id, categoria_id)
);

CREATE TABLE janelas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tarefa_id uuid NOT NULL REFERENCES tarefas (id) ON DELETE CASCADE,
    dias_semana integer[] NOT NULL,
    hora_inicio time NOT NULL,
    hora_fim time NOT NULL
);
CREATE INDEX janelas_tarefa ON janelas (tarefa_id);

CREATE TABLE ocorrencias (
    tarefa_id uuid NOT NULL REFERENCES tarefas (id) ON DELETE CASCADE,
    data date NOT NULL,
    estado text NOT NULL CHECK (estado IN ('feita', 'pulada')),
    marcada_em timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (tarefa_id, data)
);

-- +goose Down
DROP TABLE ocorrencias;
DROP TABLE janelas;
DROP TABLE tarefa_categorias;
DROP TABLE metas;
DROP TABLE tarefas;
