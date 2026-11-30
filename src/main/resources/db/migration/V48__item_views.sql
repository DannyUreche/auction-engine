-- What a logged-in user looked at, for the recommendations: visits (a new tab on the item page) and time spent
-- (credited from the 15 s presence heartbeats). Deleted with the user or the item; the user can clear it.
CREATE TABLE item_views
(
    user_id    INT       NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    item_id    INT       NOT NULL REFERENCES items (id) ON DELETE CASCADE,
    visits     INT       NOT NULL DEFAULT 1,
    seconds    INT       NOT NULL DEFAULT 0,
    first_seen TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (user_id, item_id)
);

CREATE INDEX idx_item_views_user_recent ON item_views (user_id, last_seen DESC);
