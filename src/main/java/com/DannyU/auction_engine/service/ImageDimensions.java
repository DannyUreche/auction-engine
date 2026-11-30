package com.DannyU.auction_engine.service;

import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Iterator;

// Protection against "decompression bombs": a few-kilobyte PNG can declare 30000 x 30000 pixels, and decoding it
// (ImageIO.read for a thumbnail) would need gigabytes of memory and take the server down. The width and height are
// read from the file header only, without decoding the pixels.
final class ImageDimensions {

    static final int MAX_SIDE = 10_000;
    static final long MAX_PIXELS = 40_000_000L; // 40 megapixels: any phone photo fits

    private ImageDimensions() {
    }

    // true when the header can be read and the size is reasonable; false for oversized images. Formats Java can't
    // read (WebP) return true: they are never decoded on the server.
    static boolean acceptable(byte[] data) {
        try (ImageInputStream input = ImageIO.createImageInputStream(new ByteArrayInputStream(data))) {
            Iterator<ImageReader> readers = input == null ? null : ImageIO.getImageReaders(input);
            if (readers == null || !readers.hasNext()) {
                return true;
            }
            ImageReader reader = readers.next();
            try {
                reader.setInput(input, true, true);
                long width = reader.getWidth(0);
                long height = reader.getHeight(0);
                return width > 0 && height > 0 && width <= MAX_SIDE && height <= MAX_SIDE && width * height <= MAX_PIXELS;
            } finally {
                reader.dispose();
            }
        } catch (IOException | RuntimeException e) {
            return false;
        }
    }
}
