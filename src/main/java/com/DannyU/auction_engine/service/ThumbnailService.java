package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.ImageMedium;
import com.DannyU.auction_engine.entity.ImageThumbnail;
import com.DannyU.auction_engine.entity.ItemImage;
import com.DannyU.auction_engine.repository.ImageMediumRepository;
import com.DannyU.auction_engine.repository.ImageThumbnailRepository;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.awt.image.BufferedImage;
import java.util.Optional;

// Smaller copies of item photos, made the first time they are asked for and stored:
// - thumbnail: 480 px wide JPEG for cards and lists (~30 KB instead of the full photo, up to 2048 px);
// - medium: 1280 px wide JPEG for the item gallery on phone screens (the browser picks it through srcset; bigger
//   screens still get the full photo). Only made from JPEGs wider than that, so small photos, GIFs (animation) and
//   PNGs (transparency) are always served as they were uploaded.
// Two requests for the same new copy at once both make it; the second insert is skipped (ON CONFLICT).
@Service
@RequiredArgsConstructor
public class ThumbnailService {

    static final int WIDTH = 480;
    static final float QUALITY = 0.78f;
    static final int MEDIUM_WIDTH = 1280; // a 390-430 px phone screen at 3x density
    static final float MEDIUM_QUALITY = 0.92f;

    private final ImageThumbnailRepository thumbnailRepository;
    private final ImageMediumRepository mediumRepository;
    private final ImageStorageService imageStorageService;
    private final EntityManager entityManager;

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
        save("image_thumbnails", filename, data);
        return Optional.of(data);
    }

    // Medium bytes (JPEG), or empty when the original should be served (missing, not a JPEG, not wider than
    // MEDIUM_WIDTH once upright, or can't be decoded)
    @Transactional
    public Optional<byte[]> medium(String filename) {
        Optional<ImageMedium> stored = mediumRepository.findById(filename);
        if (stored.isPresent()) {
            return Optional.of(stored.get().getData());
        }
        Optional<ItemImage> original = imageStorageService.find(filename);
        if (original.isEmpty()) {
            return Optional.empty();
        }
        byte[] data = mediumOf(original.get().getData());
        if (data == null) {
            return Optional.empty();
        }
        save("image_mediums", filename, data);
        return Optional.of(data);
    }

    static byte[] resize(byte[] original) {
        // Upright (EXIF rotation) and never decoded when oversized (pictures stored before the upload check):
        // then the original is served
        BufferedImage source = PhotoOptimizer.upright(original, WIDTH * 2);
        return source == null ? null : PhotoOptimizer.jpeg(PhotoOptimizer.scaleToFit(source, WIDTH, Integer.MAX_VALUE), QUALITY);
    }

    static byte[] mediumOf(byte[] original) {
        JpegMetadata.Info info = JpegMetadata.isJpeg(original) ? JpegMetadata.info(original) : null;
        if (info == null || (info.sideways() ? info.height() : info.width()) <= MEDIUM_WIDTH) {
            return null;
        }
        BufferedImage source = PhotoOptimizer.upright(original, MEDIUM_WIDTH);
        return source == null ? null
                : PhotoOptimizer.jpeg(PhotoOptimizer.scaleToFit(source, MEDIUM_WIDTH, Integer.MAX_VALUE), MEDIUM_QUALITY);
    }

    private void save(String table, String filename, byte[] data) {
        entityManager.createNativeQuery("INSERT INTO " + table + " (filename, data) VALUES (:f, :d) ON CONFLICT (filename) DO NOTHING")
                .setParameter("f", filename).setParameter("d", data).executeUpdate();
    }
}
