-- +goose Up
ALTER TABLE google_eventos ADD COLUMN data date NOT NULL;

-- +goose Down
ALTER TABLE google_eventos DROP COLUMN data;
