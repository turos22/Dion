-- +goose Up
CREATE TABLE setor_fotos (
    setor_id uuid PRIMARY KEY REFERENCES setores (id) ON DELETE CASCADE,
    tipo text NOT NULL CHECK (tipo IN ('image/jpeg', 'image/png', 'image/webp')),
    dados bytea NOT NULL,
    alterada_em timestamptz NOT NULL DEFAULT now()
);

-- +goose Down
DROP TABLE setor_fotos;
