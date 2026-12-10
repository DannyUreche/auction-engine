-- Search that forgives diacritics, typos and other word forms ("bicicletă", "bicicelta", "biciclete" all find
-- "bicicleta"). The database only needs simple LIKE patterns over one normalized text per listing; the smart part
-- (typos, word forms, synonyms, categories) is worked out by SmartSearch before the query.
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- lower case without diacritics (ă â î ș ş ț ţ ...); IMMUTABLE so a generated column can use it
CREATE OR REPLACE FUNCTION search_norm(t TEXT) RETURNS TEXT
    LANGUAGE sql IMMUTABLE PARALLEL SAFE AS
$$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, coalesce(t, ''))) $$;

-- name + description as ' word word ... ': letters and digits only, one space between words and one at each end,
-- so '%x%' = anywhere, '% x%' = at the start of a word, '% x %' = a whole word
ALTER TABLE items ADD COLUMN search_doc TEXT
    GENERATED ALWAYS AS (' ' || trim(regexp_replace(search_norm(name) || ' ' || search_norm(description), '[^a-z0-9]+', ' ', 'g')) || ' ') STORED;

-- the LIKE patterns above can use it
CREATE INDEX idx_items_search_doc ON items USING gin (search_doc gin_trgm_ops);
