package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.ItemImage;
import com.DannyU.auction_engine.repository.ItemImageRepository;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReadParam;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageInputStream;
import javax.imageio.stream.ImageOutputStream;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Iterator;
import java.util.List;

// The server side of the photo rules in frontend photoPrep.js (the browser normally does this before the upload;
// this is the safety net for other clients and for photos stored before 2026-12-05):
// - a JPEG that is small enough and upright keeps every pixel, only its metadata (EXIF with GPS, XMP, IPTC,
//   comments) is cut out;
// - a bigger or sideways JPEG is turned upright and saved at MAX_SIDE pixels on its longer side, quality 0.95;
// - other formats are left as they are.
// Photos stored before this existed are processed a few at a time in the background (item_images.optimized, V55).
@Slf4j
@Service
@RequiredArgsConstructor
public class PhotoOptimizer {

    static final int MAX_SIDE = 2048;
    static final float QUALITY = 0.95f; // same as the browser (photoPrep.js)
    private static final int BATCH = 30;
    private static final long BATCH_MILLIS = 10_000; // at most ~10 s of work per minute on the small server

    // One big decode at a time: a 12 MP photo needs ~36 MB of pixels and the free server has ~280 MB of heap
    private static final Object DECODE_LOCK = new Object();

    private final ItemImageRepository itemImageRepository;
    private final EntityManager entityManager;
    private final TransactionTemplate transactionTemplate;
    private final ImageCache imageCache;

    @Value("${app.images.optimize-stored:true}")
    private boolean optimizeStored;

    // The bytes to store for an upload (the same array when nothing needs to change)
    public static byte[] optimize(byte[] data) {
        JpegMetadata.Info info = JpegMetadata.isJpeg(data) ? JpegMetadata.info(data) : null;
        if (info == null) {
            return data;
        }
        byte[] stripped = JpegMetadata.strip(data);
        if (info.orientation() == 1 && info.longerSide() <= MAX_SIDE) {
            return stripped == null ? data : stripped;
        }
        byte[] redrawn;
        synchronized (DECODE_LOCK) {
            BufferedImage upright = upright(data, MAX_SIDE);
            redrawn = upright == null ? null : jpeg(scaleToFit(upright, MAX_SIDE, MAX_SIDE), QUALITY);
        }
        if (redrawn != null) {
            return redrawn;
        }
        // Couldn't decode (e.g. a CMYK JPEG): without its EXIF rotation a sideways photo would show wrongly, so it
        // keeps its metadata in that case
        return info.orientation() == 1 && stripped != null ? stripped : data;
    }

    // Decodes a picture upright (EXIF rotation applied for JPEGs). To keep memory low it skips pixels while
    // reading when the picture is at least twice as big as `needed` (its longer side stays >= needed).
    static BufferedImage upright(byte[] data, int needed) {
        if (!ImageDimensions.acceptable(data)) {
            return null;
        }
        JpegMetadata.Info info = JpegMetadata.isJpeg(data) ? JpegMetadata.info(data) : null;
        try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(data))) {
            Iterator<ImageReader> readers = input == null ? null : ImageIO.getImageReaders(input);
            if (readers == null || !readers.hasNext()) {
                return null;
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(input, true, true);
                int longer = Math.max(reader.getWidth(0), reader.getHeight(0));
                ImageReadParam param = reader.getDefaultReadParam();
                int step = Math.max(1, longer / needed);
                if (step > 1) {
                    param.setSourceSubsampling(step, step, 0, 0);
                }
                BufferedImage source = reader.read(0, param);
                return rotate(source, info == null ? 1 : info.orientation());
            } finally {
                reader.dispose();
            }
        } catch (IOException | RuntimeException e) {
            log.warn("Could not decode a photo: {}", e.getMessage());
            return null;
        }
    }

    // Applies an EXIF orientation (2-8) to the decoded pixels
    static BufferedImage rotate(BufferedImage source, int orientation) {
        if (orientation <= 1 || orientation > 8) {
            return source;
        }
        int w = source.getWidth();
        int h = source.getHeight();
        boolean turned = orientation >= 5;
        AffineTransform t = switch (orientation) {
            case 2 -> new AffineTransform(-1, 0, 0, 1, w, 0);   // mirrored
            case 3 -> new AffineTransform(-1, 0, 0, -1, w, h);  // upside down
            case 4 -> new AffineTransform(1, 0, 0, -1, 0, h);   // mirrored vertically
            case 5 -> new AffineTransform(0, 1, 1, 0, 0, 0);    // transposed
            case 6 -> new AffineTransform(0, 1, -1, 0, h, 0);   // turn 90 degrees clockwise
            case 7 -> new AffineTransform(0, -1, -1, 0, h, w);  // transversed
            default -> new AffineTransform(0, -1, 1, 0, 0, w);  // 8: turn 90 degrees counterclockwise
        };
        BufferedImage target = new BufferedImage(turned ? h : w, turned ? w : h, pixelType(source));
        Graphics2D g = target.createGraphics();
        g.drawImage(source, t, null);
        g.dispose();
        return target;
    }

    // Scaled down (never up) to fit maxWidth x maxHeight; transparent parts become white
    static BufferedImage scaleToFit(BufferedImage source, int maxWidth, int maxHeight) {
        double scale = Math.min(1, Math.min(maxWidth / (double) source.getWidth(), maxHeight / (double) source.getHeight()));
        int width = Math.max(1, (int) Math.round(source.getWidth() * scale));
        int height = Math.max(1, (int) Math.round(source.getHeight() * scale));
        BufferedImage current = source;
        // Halve while more than twice too big: one bicubic step from far away loses detail and adds jagged edges
        while (current.getWidth() / 2 >= width && current.getHeight() / 2 >= height) {
            current = draw(current, current.getWidth() / 2, current.getHeight() / 2);
        }
        if (current.getWidth() == width && current.getHeight() == height && current.getType() == BufferedImage.TYPE_INT_RGB) {
            return current;
        }
        return draw(current, width, height);
    }

    private static BufferedImage draw(BufferedImage source, int width, int height) {
        BufferedImage target = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = target.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        g.setColor(Color.WHITE);
        g.fillRect(0, 0, width, height);
        g.drawImage(source, 0, 0, width, height, null);
        g.dispose();
        return target;
    }

    private static int pixelType(BufferedImage source) {
        return source.getColorModel().hasAlpha() ? BufferedImage.TYPE_INT_ARGB : BufferedImage.TYPE_INT_RGB;
    }

    static byte[] jpeg(BufferedImage image, float quality) {
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpg").next();
        try {
            ImageWriteParam params = writer.getDefaultWriteParam();
            params.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            params.setCompressionQuality(quality);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (ImageOutputStream stream = ImageIO.createImageOutputStream(out)) {
                writer.setOutput(stream);
                writer.write(null, new IIOImage(image, null, null), params);
            }
            return out.toByteArray();
        } catch (IOException | RuntimeException e) {
            log.warn("Could not encode a photo: {}", e.getMessage());
            return null;
        } finally {
            writer.dispose();
        }
    }

    // Photos stored before 2026-12-05: up to 30 (or ~10 s of work) per minute, each in its own transaction (never the
    // whole table in memory); small demo pictures go fast, a camera photo takes a second or two
    @Scheduled(initialDelay = 60_000, fixedDelay = 60_000)
    public void optimizeStoredPhotos() {
        if (optimizeStored) {
            optimizeBatch(BATCH);
        }
    }

    // Processes up to `limit` photos not yet optimized, stopping after BATCH_MILLIS; returns how many it handled
    public int optimizeBatch(int limit) {
        long started = System.currentTimeMillis();
        int done = 0;
        @SuppressWarnings("unchecked")
        List<String> names = entityManager.createNativeQuery(
                        "SELECT filename FROM item_images WHERE NOT optimized ORDER BY created_at LIMIT :limit")
                .setParameter("limit", limit).getResultList();
        for (String name : names) {
            if (System.currentTimeMillis() - started > BATCH_MILLIS) {
                break;
            }
            try {
                transactionTemplate.executeWithoutResult(status -> optimizeStoredPhoto(name));
            } catch (RuntimeException e) {
                // Never retried: a photo that fails would otherwise stay first in the queue and block the rest
                log.warn("Could not optimize stored photo {}: {}", name, e.getMessage());
                transactionTemplate.executeWithoutResult(status -> entityManager
                        .createNativeQuery("UPDATE item_images SET optimized = TRUE WHERE filename = :f")
                        .setParameter("f", name).executeUpdate());
            }
            done++;
        }
        return done;
    }

    void optimizeStoredPhoto(String filename) {
        ItemImage image = itemImageRepository.findById(filename).orElse(null);
        if (image == null || image.isOptimized()) {
            return;
        }
        byte[] data = image.getData();
        byte[] optimized = optimize(data);
        if (optimized != data) {
            log.info("Optimized stored photo {}: {} KB -> {} KB", filename, data.length / 1024, optimized.length / 1024);
            image.setData(optimized);
            // Its smaller copies may have been made sideways from the old bytes: made again on the next request
            entityManager.createNativeQuery("DELETE FROM image_thumbnails WHERE filename = :f").setParameter("f", filename).executeUpdate();
            entityManager.createNativeQuery("DELETE FROM image_mediums WHERE filename = :f").setParameter("f", filename).executeUpdate();
            imageCache.evict(filename);
        }
        image.setOptimized(true);
        // Detach the bytes right away: the next photo shouldn't keep this one in memory
        entityManager.flush();
        entityManager.detach(image);
    }
}
