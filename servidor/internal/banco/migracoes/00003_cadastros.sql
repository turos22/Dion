-- +goose Up
CREATE TABLE setores (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    nome text NOT NULL,
    prefixo text NOT NULL,
    cor text,
    arquivado boolean NOT NULL DEFAULT false,
    proximo_numero integer NOT NULL DEFAULT 1,
    criado_em timestamptz NOT NULL DEFAULT now(),
    UNIQUE (usuario_id, prefixo)
);

CREATE TABLE categorias (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    nome text NOT NULL,
    cor text
);
CREATE UNIQUE INDEX categorias_nome_unico ON categorias (usuario_id, lower(nome));

CREATE TABLE origens (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    nome text NOT NULL
);
CREATE UNIQUE INDEX origens_nome_unico ON origens (usuario_id, lower(nome));

-- +goose Down
DROP TABLE origens;
DROP TABLE categorias;
DROP TABLE setores;
