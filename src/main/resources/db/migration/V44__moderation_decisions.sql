-- Digital Services Act: every moderation decision (item removed, account blocked) with its statement of reasons,
-- whether automated detection was involved, and the user's appeal (internal complaint) with its outcome.
-- The item may be deleted later, so its id and name are copied, not referenced.
CREATE TABLE moderation_decisions
(
    id                 SERIAL PRIMARY KEY,
    user_id            INT          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    item_id            INT,
    item_name          VARCHAR(100),
    action             VARCHAR(30)  NOT NULL,
    ground             VARCHAR(30)  NOT NULL,
    explanation        TEXT         NOT NULL,
    detected_by_ai     BOOLEAN      NOT NULL DEFAULT FALSE,
    reports_handled    INT          NOT NULL DEFAULT 0,
    first_report_at    TIMESTAMP,
    admin              VARCHAR(50)  NOT NULL,
    created_at         TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    appeal_text        TEXT,
    appeal_at          TIMESTAMP,
    appeal_status      VARCHAR(12),
    appeal_reply       TEXT,
    appeal_resolved_at TIMESTAMP
);

CREATE INDEX idx_moderation_decisions_user ON moderation_decisions (user_id);
CREATE INDEX idx_moderation_decisions_appeal ON moderation_decisions (appeal_status);
