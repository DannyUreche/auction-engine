-- Pilot feedback: what testers report from any page (logged in or not); admins mark it done
CREATE TABLE feedback
(
    id         SERIAL PRIMARY KEY,
    user_id    INT          REFERENCES users (id) ON DELETE SET NULL,
    kind       VARCHAR(12)  NOT NULL,
    rating     SMALLINT,
    message    TEXT         NOT NULL,
    path       VARCHAR(200) NOT NULL,
    browser    VARCHAR(60),
    status     VARCHAR(8)   NOT NULL DEFAULT 'NEW',
    created_at TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_feedback_created ON feedback (created_at);
