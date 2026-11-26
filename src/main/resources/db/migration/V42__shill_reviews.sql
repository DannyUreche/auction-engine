-- Shill bidding detection: pairs (bidder, seller) an admin has looked at and found fine are not flagged again
CREATE TABLE shill_reviews
(
    bidder_id  INT         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    seller_id  INT         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    admin      VARCHAR(50) NOT NULL,
    created_at TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (bidder_id, seller_id)
);
