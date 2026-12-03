-- The user's country (ISO 3166 alpha-2) and interface language, chosen at registration and changeable in the
-- account settings: the country gives the home currency of the converter and its default bank
ALTER TABLE users ADD COLUMN country VARCHAR(2) NOT NULL DEFAULT 'RO';
ALTER TABLE users ADD COLUMN language VARCHAR(2) NOT NULL DEFAULT 'ro';
