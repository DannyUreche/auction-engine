-- Indexes for the columns the app filters and sorts on most (PostgreSQL doesn't index foreign keys by itself)
CREATE INDEX IF NOT EXISTS idx_bids_bidder ON bids (bidder_id, created_at DESC);  -- my bids, leaderboard, interest profile, shill checks
CREATE INDEX IF NOT EXISTS idx_bids_created ON bids (created_at DESC);           -- latest bids on the site, market statistics
CREATE INDEX IF NOT EXISTS idx_items_seller ON items (seller_id);               -- profiles, "my items", seller statistics
CREATE INDEX IF NOT EXISTS idx_items_winner ON items (winner_id);               -- won items, badges
CREATE INDEX IF NOT EXISTS idx_items_active_end ON items (active, end_time);    -- the closing job (every 15 s), active lists
CREATE INDEX IF NOT EXISTS idx_watched_items_item ON watched_items (item_id);   -- watchers per item (feed popularity, notifications)
CREATE INDEX IF NOT EXISTS idx_item_photos_filename ON item_photos (image_filename); -- is a picture still used before deleting it
