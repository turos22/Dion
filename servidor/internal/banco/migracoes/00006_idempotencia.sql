-- +goose Up
CREATE TABLE idempotencia (
    usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    chave text NOT NULL,
    hash_corpo bytea NOT NULL,
    status int,
    resposta jsonb,
    criada_em timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (usuario_id, chave)
);

-- +goose Down
DROP TABLE idempotencia;
