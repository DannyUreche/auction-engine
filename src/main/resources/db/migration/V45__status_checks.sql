-- Status page: one row per minute while the app runs (a missing minute = the app was down or restarting).
-- requests/errors/avg_ms are the HTTP traffic of that minute (live event streams excluded).
CREATE TABLE status_checks
(
    id         SERIAL PRIMARY KEY,
    checked_at TIMESTAMP NOT NULL,
    ok         BOOLEAN   NOT NULL,
    db_ms      INT,
    requests   INT       NOT NULL DEFAULT 0,
    errors     INT       NOT NULL DEFAULT 0,
    avg_ms     INT
);

CREATE INDEX idx_status_checks_time ON status_checks (checked_at);
