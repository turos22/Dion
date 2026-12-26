-- +goose Up
CREATE TABLE rotinas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    nome text NOT NULL CHECK (char_length(nome) BETWEEN 1 AND 80),
    icone text NOT NULL,
    cor text,
    frase text NOT NULL DEFAULT '' CHECK (char_length(frase) <= 140),
    dias_semana integer[] NOT NULL CHECK (cardinality(dias_semana) > 0 AND dias_semana <@ ARRAY[0, 1, 2, 3, 4, 5, 6]),
    horarios text[] NOT NULL DEFAULT '{}' CHECK (cardinality(horarios) <= 6),
    ativa boolean NOT NULL DEFAULT true,
    ordem integer NOT NULL DEFAULT 0,
    criada_em timestamptz NOT NULL DEFAULT now(),
    alterada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX rotinas_usuario ON rotinas (usuario_id, ordem);

CREATE TABLE rotina_marcas (
    rotina_id uuid NOT NULL REFERENCES rotinas (id) ON DELETE CASCADE,
    data date NOT NULL,
    marcada_em timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (rotina_id, data)
);

-- +goose Down
DROP TABLE rotina_marcas;
DROP TABLE rotinas;
