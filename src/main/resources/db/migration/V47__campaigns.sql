-- Seasonal campaigns (Black Friday, Christmas, Easter, ...): created automatically from the calendar or by an admin.
-- Sellers enroll an item with a discount on its "buy now" price; while the campaign runs the item's buy_now_price is
-- the discounted one and the original is kept here, then restored when the campaign ends.
CREATE TABLE campaigns
(
    id           SERIAL PRIMARY KEY,
    slug         VARCHAR(40)  NOT NULL UNIQUE,
    name         VARCHAR(80)  NOT NULL,
    theme        VARCHAR(20)  NOT NULL,
    description  VARCHAR(300) NOT NULL,
    starts_at    TIMESTAMP    NOT NULL,
    ends_at      TIMESTAMP    NOT NULL,
    max_discount SMALLINT     NOT NULL DEFAULT 50,
    automatic    BOOLEAN      NOT NULL DEFAULT TRUE,
    started      BOOLEAN      NOT NULL DEFAULT FALSE,
    finished     BOOLEAN      NOT NULL DEFAULT FALSE
);

CREATE INDEX idx_campaigns_dates ON campaigns (starts_at, ends_at);

CREATE TABLE campaign_items
(
    campaign_id      INT           NOT NULL REFERENCES campaigns (id) ON DELETE CASCADE,
    item_id          INT           NOT NULL REFERENCES items (id) ON DELETE CASCADE,
    discount_percent SMALLINT      NOT NULL,
    original_buy_now NUMERIC(12, 2),
    applied          BOOLEAN       NOT NULL DEFAULT FALSE,
    PRIMARY KEY (campaign_id, item_id)
);

CREATE INDEX idx_campaign_items_item ON campaign_items (item_id);
