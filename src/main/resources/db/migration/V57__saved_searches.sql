-- Saved searches: an alert keeps every filter of the search page (text, category, subcategory, characteristics,
-- auction types, county, price and its currency, sorting) as a JSON object of the page's URL parameters, plus a name
-- and whether a new matching auction sends a notification. The four old columns become that JSON.
ALTER TABLE saved_alerts ADD COLUMN name VARCHAR(80);
ALTER TABLE saved_alerts ADD COLUMN filters TEXT;
ALTER TABLE saved_alerts ADD COLUMN notify BOOLEAN NOT NULL DEFAULT TRUE;

UPDATE saved_alerts SET
    filters = jsonb_strip_nulls(jsonb_build_object(
            'q', query,
            'cat', category,
            'min', trim_scale(min_price)::text,
            'max', trim_scale(max_price)::text))::text,
    name = LEFT(COALESCE(query, 'Cautare salvata'), 80);

ALTER TABLE saved_alerts ALTER COLUMN filters SET NOT NULL;
ALTER TABLE saved_alerts ALTER COLUMN name SET NOT NULL;
ALTER TABLE saved_alerts DROP COLUMN query;
ALTER TABLE saved_alerts DROP COLUMN category;
ALTER TABLE saved_alerts DROP COLUMN min_price;
ALTER TABLE saved_alerts DROP COLUMN max_price;
