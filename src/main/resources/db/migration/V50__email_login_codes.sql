-- One-time login codes sent by email ("Intra cu un cod pe email"): 6 digits, valid 10 minutes, single use.
-- Only the SHA-256 of "<user id>:<code>" is stored.
CREATE TABLE email_login_codes
(
    id         SERIAL PRIMARY KEY,
    user_id    INT         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    code_hash  VARCHAR(64) NOT NULL,
    expires_at TIMESTAMP   NOT NULL,
    created_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_email_login_codes_user ON email_login_codes (user_id);
