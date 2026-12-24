-- +goose Up
CREATE TABLE sessoes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    familia uuid NOT NULL,
    acesso_hash bytea NOT NULL UNIQUE,
    acesso_expira timestamptz NOT NULL,
    renovacao_hash bytea NOT NULL UNIQUE,
    renovacao_expira timestamptz NOT NULL,
    substituida_em timestamptz,
    revogada_em timestamptz,
    criada_em timestamptz NOT NULL
);
CREATE INDEX sessoes_familia ON sessoes (familia);
CREATE INDEX sessoes_usuario ON sessoes (usuario_id);

CREATE TABLE tokens_senha (
    hash bytea PRIMARY KEY,
    usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    finalidade text NOT NULL CHECK (finalidade IN ('definir', 'redefinir')),
    expira timestamptz NOT NULL,
    usado_em timestamptz
);
CREATE INDEX tokens_senha_usuario ON tokens_senha (usuario_id);

-- +goose Down
DROP TABLE tokens_senha;
DROP TABLE sessoes;
