-- When a listing was put up ("Incarcat acum 5 h" on the item page). Listings from before stay NULL: their real
-- creation time is unknown and the page shows nothing rather than a guess.
ALTER TABLE items ADD COLUMN created_at TIMESTAMP(6);
