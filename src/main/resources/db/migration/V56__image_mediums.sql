-- Medium JPEG copies (1280 px wide) of item photos for phone screens, made on first request (ThumbnailService.medium)
CREATE TABLE image_mediums
(
    filename   VARCHAR(255) PRIMARY KEY REFERENCES item_images (filename) ON DELETE CASCADE,
    data       BYTEA     NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
