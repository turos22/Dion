-- +goose Up
-- Tokens pessoais de acesso (MCP). Só o SHA-256 do token é guardado.
CREATE TABLE tokens_acesso (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    nome text NOT NULL,
    hash bytea NOT NULL UNIQUE,
    criado_em timestamptz NOT NULL DEFAULT now(),
    ultimo_uso_em timestamptz,
    revogado_em timestamptz
);
CREATE INDEX tokens_acesso_usuario ON tokens_acesso (usuario_id, criado_em DESC);

-- Um registro por usuário e dia: a geração das recomendações acontece uma vez só, com ou sem sucesso.
CREATE TABLE ia_recomendacoes_dias (
    usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    data date NOT NULL,
    gerado_em timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (usuario_id, data)
);

CREATE TABLE ia_recomendacoes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    data date NOT NULL,
    ordem int NOT NULL,
    titulo text NOT NULL,
    motivo text NOT NULL,
    tarefa_id uuid REFERENCES tarefas (id) ON DELETE SET NULL,
    dispensada_em timestamptz,
    UNIQUE (usuario_id, data, ordem)
);

-- +goose Down
DROP TABLE ia_recomendacoes;
DROP TABLE ia_recomendacoes_dias;
DROP TABLE tokens_acesso;
