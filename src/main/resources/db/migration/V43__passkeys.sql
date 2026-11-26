-- Passkeys (WebAuthn): log in with the phone's / laptop's fingerprint, face or PIN instead of a password.
-- Only the public key is stored; the private key never leaves the user's device.
CREATE TABLE passkeys
(
    id            SERIAL PRIMARY KEY,
    user_id       INT          NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    credential_id VARCHAR(1400) NOT NULL UNIQUE,
    public_key    BYTEA        NOT NULL,
    algorithm     INT          NOT NULL,
    sign_count    BIGINT       NOT NULL DEFAULT 0,
    name          VARCHAR(60)  NOT NULL,
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_used_at  TIMESTAMP
);

CREATE INDEX idx_passkeys_user ON passkeys (user_id);
