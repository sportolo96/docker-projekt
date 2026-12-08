#!/bin/sh
set -eu

APP_PASSWORD=$(cat /run/secrets/konyvjelzo_app_password)
export APP_PASSWORD

psql --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set ON_ERROR_STOP=1 <<'SQL'
\getenv app_password APP_PASSWORD

BEGIN;
CREATE ROLE bookshelf_api LOGIN PASSWORD :'app_password';

CREATE TABLE books (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title varchar(160) NOT NULL CHECK (length(trim(title)) > 0),
    author varchar(120) NOT NULL CHECK (length(trim(author)) > 0),
    finished boolean NOT NULL DEFAULT false
);

GRANT USAGE ON SCHEMA public TO bookshelf_api;
GRANT SELECT ON books TO bookshelf_api;
GRANT INSERT (title, author), UPDATE (finished) ON books TO bookshelf_api;
COMMIT;
SQL
