-- +goose Up
CREATE TABLE usuarios (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    nome text NOT NULL,
    email text NOT NULL,
    senha_hash text,
    google_sub text UNIQUE,
    fuso text NOT NULL DEFAULT 'America/Sao_Paulo',
    resumo_ativo boolean NOT NULL DEFAULT true,
    resumo_horario time NOT NULL DEFAULT '07:00',
    tema text NOT NULL DEFAULT 'sistema' CHECK (tema IN ('sistema', 'claro', 'escuro')),
    criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX usuarios_email_unico ON usuarios (lower(email));

-- +goose Down
DROP TABLE usuarios;
