-- +goose Up
CREATE TABLE integracoes_google (
    usuario_id uuid PRIMARY KEY REFERENCES usuarios(id) ON DELETE CASCADE,
    token_cifrado bytea NOT NULL,
    agenda_id text NULL,
    estado text NOT NULL CHECK (estado IN ('ativa', 'revogada')),
    ultimo_envio timestamptz NULL,
    ultimo_erro text NULL,
    falhas int NOT NULL DEFAULT 0,
    proxima_tentativa timestamptz NULL,
    criada_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE google_estados_oauth (
    estado text PRIMARY KEY,
    usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    volta text NOT NULL,
    expira_em timestamptz NOT NULL
);

CREATE TABLE google_eventos (
    usuario_id uuid NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    evento_id text NOT NULL,
    hash text NOT NULL,
    PRIMARY KEY (usuario_id, evento_id)
);

ALTER TABLE tarefas ADD COLUMN lembrete_destino text NOT NULL DEFAULT 'app'
    CHECK (lembrete_destino IN ('app', 'google', 'ambos'));

-- +goose Down
ALTER TABLE tarefas DROP COLUMN lembrete_destino;
DROP TABLE google_eventos;
DROP TABLE google_estados_oauth;
DROP TABLE integracoes_google;
