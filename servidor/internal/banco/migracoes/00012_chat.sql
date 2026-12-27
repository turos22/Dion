-- +goose Up
CREATE TABLE chat_conversas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    titulo text NOT NULL DEFAULT '',
    criada_em timestamptz NOT NULL DEFAULT now(),
    alterada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_conversas_usuario ON chat_conversas (usuario_id, alterada_em DESC);

-- conteudo é json (não jsonb) para guardar os bytes exatos do Claude e reenviá-los sem alteração.
CREATE TABLE chat_mensagens (
    id bigserial PRIMARY KEY,
    conversa_id uuid NOT NULL REFERENCES chat_conversas (id) ON DELETE CASCADE,
    papel text NOT NULL CHECK (papel IN ('user', 'assistant')),
    conteudo json NOT NULL,
    criada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_mensagens_conversa ON chat_mensagens (conversa_id, id);

CREATE TABLE chat_propostas (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id uuid NOT NULL REFERENCES usuarios (id) ON DELETE CASCADE,
    conversa_id uuid NOT NULL REFERENCES chat_conversas (id) ON DELETE CASCADE,
    dados jsonb NOT NULL,
    estado text NOT NULL DEFAULT 'pendente' CHECK (estado IN ('pendente', 'criada', 'descartada')),
    tarefa_id uuid,
    criada_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_propostas_conversa ON chat_propostas (conversa_id, criada_em);

CREATE TABLE ia_uso (
    id bigserial PRIMARY KEY,
    usuario_id uuid REFERENCES usuarios (id) ON DELETE SET NULL,
    operacao text NOT NULL,
    modelo text NOT NULL,
    tokens_entrada bigint NOT NULL DEFAULT 0,
    tokens_saida bigint NOT NULL DEFAULT 0,
    tokens_cache_leitura bigint NOT NULL DEFAULT 0,
    tokens_cache_escrita bigint NOT NULL DEFAULT 0,
    custo_usd numeric(12, 6) NOT NULL,
    em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ia_uso_em ON ia_uso (em);

-- +goose Down
DROP TABLE ia_uso;
DROP TABLE chat_propostas;
DROP TABLE chat_mensagens;
DROP TABLE chat_conversas;
