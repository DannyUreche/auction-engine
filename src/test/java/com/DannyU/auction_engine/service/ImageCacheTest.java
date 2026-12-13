package com.DannyU.auction_engine.service;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.file.Path;

import static org.assertj.core.api.Assertions.assertThat;

// The disk cache in front of the photo table: what goes in comes out, sizes are kept apart, deletes and size limits work
class ImageCacheTest {

    @TempDir
    Path directory;

    @Test
    void keepsEachSizeOfAPhotoAndForgetsThemAllOnEvict() {
        ImageCache cache = new ImageCache(10, directory.toString());
        cache.put("a1b2.jpg", "full", new ImageCache.Entry("image/png", new byte[]{1, 2, 3}));
        cache.put("a1b2.jpg", "thumb", new ImageCache.Entry("image/jpeg", new byte[]{4}));

        ImageCache.Entry full = cache.get("a1b2.jpg", "full").orElseThrow();
        assertThat(full.contentType()).isEqualTo("image/png");
        assertThat(full.data()).containsExactly(1, 2, 3);
        assertThat(cache.get("a1b2.jpg", "thumb").orElseThrow().data()).containsExactly(4);
        assertThat(cache.get("a1b2.jpg", "medium")).isEmpty();

        cache.evict("a1b2.jpg");
        assertThat(cache.get("a1b2.jpg", "full")).isEmpty();
        assertThat(cache.get("a1b2.jpg", "thumb")).isEmpty();
    }

    @Test
    void neverTouchesOddNamesOrSizes() {
        ImageCache cache = new ImageCache(10, directory.toString());
        cache.put("../secret", "full", new ImageCache.Entry("image/png", new byte[]{1}));
        cache.put("ok.jpg", "huge", new ImageCache.Entry("image/png", new byte[]{1}));
        assertThat(cache.get("../secret", "full")).isEmpty();
        assertThat(cache.get("ok.jpg", "huge")).isEmpty();
    }

    @Test
    void dropsTheLeastRecentlyUsedPhotosWhenFull() throws Exception {
        ImageCache cache = new ImageCache(1, directory.toString()); // 1 MB, a photo may use a tenth of it
        byte[] photo = new byte[90 * 1024];
        for (int i = 0; i < 10; i++) {
            cache.put("p" + i + ".jpg", "full", new ImageCache.Entry("image/jpeg", photo));
            Thread.sleep(15); // distinct "last used" times
        }
        cache.get("p0.jpg", "full"); // used again: now the newest
        Thread.sleep(15);
        for (int i = 10; i < 14; i++) {
            cache.put("p" + i + ".jpg", "full", new ImageCache.Entry("image/jpeg", photo));
            Thread.sleep(15);
        }
        assertThat(cache.get("p0.jpg", "full")).isPresent();
        assertThat(cache.get("p1.jpg", "full")).isEmpty();
        assertThat(cache.get("p13.jpg", "full")).isPresent();
    }

    @Test
    void offWithZeroSize() {
        ImageCache cache = new ImageCache(0, directory.toString());
        cache.put("a.jpg", "full", new ImageCache.Entry("image/png", new byte[]{1}));
        assertThat(cache.get("a.jpg", "full")).isEmpty();
    }
}
