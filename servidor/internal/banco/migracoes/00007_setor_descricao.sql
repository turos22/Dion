-- +goose Up
ALTER TABLE setores ADD COLUMN descricao text NULL;

-- +goose Down
ALTER TABLE setores DROP COLUMN descricao;
