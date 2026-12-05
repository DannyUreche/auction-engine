-- Photos are now stored without metadata (EXIF/GPS), upright and at most 2048 px (PhotoOptimizer).
-- The ones stored before are marked FALSE and processed a few per minute in the background.
ALTER TABLE item_images ADD COLUMN optimized BOOLEAN NOT NULL DEFAULT FALSE;
