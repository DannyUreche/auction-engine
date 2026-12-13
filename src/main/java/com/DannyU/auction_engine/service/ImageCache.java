package com.DannyU.auction_engine.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.FileTime;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicLong;
import java.util.regex.Pattern;
import java.util.stream.Stream;

// Keeps the photo bytes the site serves (original, thumb, medium) on the server's own disk, so each photo leaves the
// database once instead of once per visitor. The free database has a small monthly transfer allowance and photos are
// most of what it sends. The disk of the free instance is wiped on every restart, which is fine for a cache (it is
// also emptied at startup, so a local run never serves an old copy). Least recently used files go first once the
// cache is over its size; a deleted or re-encoded photo is evicted by the code that changes it.
@Slf4j
@Service
public class ImageCache {

    public record Entry(String contentType, byte[] data) {
    }

    // Our photo names are random letters, digits, dots, dashes and underscores; anything else is never cached
    private static final Pattern SAFE_NAME = Pattern.compile("[A-Za-z0-9._-]{1,200}");
    private static final List<String> SIZES = List.of("full", "thumb", "medium");

    private final long maxBytes;
    private final Path directory;
    private final AtomicLong used = new AtomicLong();

    public ImageCache(@Value("${app.images.disk-cache-mb:300}") long maxMegabytes,
                      @Value("${app.images.disk-cache-dir:}") String directory) {
        this.maxBytes = Math.max(0, maxMegabytes) * 1024 * 1024;
        this.directory = Path.of(directory.isBlank() ? System.getProperty("java.io.tmpdir") : directory, "image-cache");
        if (enabled()) {
            try {
                clear();
                Files.createDirectories(this.directory);
            } catch (IOException e) {
                log.warn("Image cache off: {}", e.getMessage());
            }
        }
    }

    private boolean enabled() {
        return maxBytes > 0;
    }

    public Optional<Entry> get(String filename, String size) {
        Path file = file(filename, size);
        if (file == null || !Files.isRegularFile(file)) {
            return Optional.empty();
        }
        try {
            byte[] stored = Files.readAllBytes(file);
            int typeLength = stored[0] & 0xff;
            String type = new String(stored, 1, typeLength, StandardCharsets.US_ASCII);
            byte[] data = java.util.Arrays.copyOfRange(stored, 1 + typeLength, stored.length);
            Files.setLastModifiedTime(file, FileTime.fromMillis(System.currentTimeMillis()));
            return Optional.of(new Entry(type, data));
        } catch (IOException | RuntimeException e) {
            return Optional.empty();
        }
    }

    public void put(String filename, String size, Entry entry) {
        Path file = file(filename, size);
        byte[] type = entry.contentType().getBytes(StandardCharsets.US_ASCII);
        if (file == null || type.length > 255 || entry.data().length > maxBytes / 10) {
            return;
        }
        try {
            // Written next to it and moved in place, so a reader never sees half a file
            Path temp = Files.createTempFile(directory, "part", ".tmp");
            try (var out = Files.newOutputStream(temp)) {
                out.write(type.length);
                out.write(type);
                out.write(entry.data());
            }
            long previous = Files.isRegularFile(file) ? Files.size(file) : 0;
            Files.move(temp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            if (used.addAndGet(Files.size(file) - previous) > maxBytes) {
                trim();
            }
        } catch (IOException | RuntimeException e) {
            log.debug("Could not cache {}: {}", filename, e.getMessage());
        }
    }

    // Every size of a photo, after it is deleted or its bytes change: now and again after the commit (a request in
    // between could still read the old row and put it back)
    public void evict(String filename) {
        remove(filename);
        if (org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
            org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                    new org.springframework.transaction.support.TransactionSynchronization() {
                        @Override
                        public void afterCompletion(int status) {
                            remove(filename);
                        }
                    });
        }
    }

    private void remove(String filename) {
        for (String size : SIZES) {
            Path file = file(filename, size);
            try {
                if (file != null) {
                    long length = Files.isRegularFile(file) ? Files.size(file) : 0;
                    if (Files.deleteIfExists(file)) {
                        used.addAndGet(-length);
                    }
                }
            } catch (IOException ignored) {
                // a file we can't delete is overwritten on the next put
            }
        }
    }

    private Path file(String filename, String size) {
        if (!enabled() || filename == null || !SAFE_NAME.matcher(filename).matches() || !SIZES.contains(size)) {
            return null;
        }
        return directory.resolve(filename + "~" + size);
    }

    // Deletes the least recently used files until the cache is down to 80% of its size
    private synchronized void trim() {
        if (used.get() <= maxBytes) {
            return;
        }
        try (Stream<Path> files = Files.list(directory)) {
            List<Path> oldestFirst = files.filter(Files::isRegularFile)
                    .sorted(Comparator.comparing(ImageCache::lastUsed)).toList();
            for (Path file : oldestFirst) {
                if (used.get() <= maxBytes * 8 / 10) {
                    break;
                }
                long length = Files.size(file);
                if (Files.deleteIfExists(file)) {
                    used.addAndGet(-length);
                }
            }
        } catch (IOException e) {
            log.debug("Could not trim the image cache: {}", e.getMessage());
        }
    }

    private static FileTime lastUsed(Path file) {
        try {
            return Files.getLastModifiedTime(file);
        } catch (IOException e) {
            return FileTime.fromMillis(0);
        }
    }

    private void clear() throws IOException {
        if (!Files.isDirectory(directory)) {
            return;
        }
        try (Stream<Path> files = Files.list(directory)) {
            for (Path file : files.toList()) {
                Files.deleteIfExists(file);
            }
        }
        used.set(0);
    }
}
