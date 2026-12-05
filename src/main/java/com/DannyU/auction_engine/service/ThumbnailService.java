package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.ImageThumbnail;
import com.DannyU.auction_engine.entity.ItemImage;
import com.DannyU.auction_engine.repository.ImageThumbnailRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.awt.image.BufferedImage;
import java.util.Optional;

// Thumbnails for cards and lists: a 480px-wide JPEG made the first time it is asked for and stored, so a page
// with 12 cards downloads ~30 KB per photo instead of the full photos (up to 2048 px).

@Service
@RequiredArgsConstructor
public class ThumbnailService {

    static final int WIDTH = 480;
    static final float QUALITY = 0.78f;

    private final ImageThumbnailRepository thumbnailRepository;
    private final ImageStorageService imageStorageService;

    // Thumbnail bytes (JPEG) or empty when the photo doesn't exist. Falls back to nothing if the format can't be
    // decoded (e.g. WebP without a decoder) - the controller then serves the original.
    @Transactional
    public Optional<byte[]> thumbnail(String filename) {
        Optional<ImageThumbnail> stored = thumbnailRepository.findById(filename);
        if (stored.isPresent()) {
            return Optional.of(stored.get().getData());
        }
        Optional<ItemImage> original = imageStorageService.find(filename);
        if (original.isEmpty()) {
            return Optional.empty();
        }
        byte[] data = resize(original.get().getData());
        if (data == null) {
            return Optional.empty();
        }
        ImageThumbnail thumbnail = new ImageThumbnail();
        thumbnail.setFilename(filename);
        thumbnail.setData(data);
        thumbnailRepository.save(thumbnail);
        return Optional.of(data);
    }

    static byte[] resize(byte[] original) {
        // Upright (EXIF rotation) and never decoded when oversized (pictures stored before the upload check):
        // then the original is served
        BufferedImage source = PhotoOptimizer.upright(original, WIDTH * 2);
        return source == null ? null : PhotoOptimizer.jpeg(PhotoOptimizer.scaleToFit(source, WIDTH, Integer.MAX_VALUE), QUALITY);
    }
}
