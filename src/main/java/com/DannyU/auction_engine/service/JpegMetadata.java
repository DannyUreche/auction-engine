package com.DannyU.auction_engine.service;

import java.io.ByteArrayOutputStream;
import java.util.ArrayList;
import java.util.List;

// Reads and removes the metadata of a JPEG without touching its pixels (same rules as frontend photoPrep.js):
// EXIF (with the GPS position where the photo was taken and the rotation the camera wrote), XMP, IPTC and comments
// live in their own segments before the image data, so they can be cut out while the compressed picture and the
// colour profile (APP2) are copied byte for byte.
final class JpegMetadata {

    record Info(int width, int height, int orientation) {
        int longerSide() {
            return Math.max(width, height);
        }

        // Orientations 5-8 turn the picture by 90 degrees: width and height swap once it is upright
        boolean sideways() {
            return orientation >= 5;
        }
    }

    private record Segment(int marker, int start, int end) {
    }

    private JpegMetadata() {
    }

    static boolean isJpeg(byte[] b) {
        return b.length > 3 && (b[0] & 0xFF) == 0xFF && (b[1] & 0xFF) == 0xD8 && (b[2] & 0xFF) == 0xFF;
    }

    // Size and EXIF orientation (1 when there is none), or null when the file doesn't parse
    static Info info(byte[] bytes) {
        List<Segment> list = segments(bytes);
        if (list == null) {
            return null;
        }
        int orientation = 1;
        int width = 0;
        int height = 0;
        for (Segment seg : list) {
            if (seg.marker == 0xE1) {
                orientation = Math.max(orientation, exifOrientation(bytes, seg));
            }
            // SOF0-SOF15 except DHT (C4), JPG (C8) and DAC (CC) carry the frame size
            if (seg.marker >= 0xC0 && seg.marker <= 0xCF && seg.marker != 0xC4 && seg.marker != 0xC8 && seg.marker != 0xCC
                    && seg.end - seg.start >= 9) {
                height = u8(bytes, seg.start + 5) << 8 | u8(bytes, seg.start + 6);
                width = u8(bytes, seg.start + 7) << 8 | u8(bytes, seg.start + 8);
            }
        }
        return width > 0 && height > 0 ? new Info(width, height, orientation) : null;
    }

    // The same JPEG without APP1 (EXIF, XMP), APP13 (IPTC) and comments; the original array when there is nothing
    // to remove; null when the file doesn't parse
    static byte[] strip(byte[] bytes) {
        List<Segment> list = segments(bytes);
        if (list == null) {
            return null;
        }
        List<Segment> drop = list.stream().filter(s -> s.marker == 0xE1 || s.marker == 0xED || s.marker == 0xFE).toList();
        if (drop.isEmpty()) {
            return bytes;
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream(bytes.length);
        int from = 0;
        for (Segment s : drop) {
            out.write(bytes, from, s.start - from);
            from = s.end;
        }
        out.write(bytes, from, bytes.length - from);
        return out.toByteArray();
    }

    // Segments up to the start of the image data (SOS), null when the structure is broken
    private static List<Segment> segments(byte[] bytes) {
        if (!isJpeg(bytes)) {
            return null;
        }
        List<Segment> list = new ArrayList<>();
        int at = 2;
        while (at + 4 <= bytes.length) {
            if (u8(bytes, at) != 0xFF) {
                return null;
            }
            int marker = u8(bytes, at + 1);
            if (marker == 0xFF) { // fill byte
                at++;
                continue;
            }
            if (marker == 0xD8 || marker == 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { // markers without a length
                at += 2;
                continue;
            }
            int length = u8(bytes, at + 2) << 8 | u8(bytes, at + 3);
            if (length < 2 || at + 2 + length > bytes.length) {
                return null;
            }
            list.add(new Segment(marker, at, at + 2 + length));
            if (marker == 0xDA) {
                return list;
            }
            at += 2 + length;
        }
        return null;
    }

    private static int exifOrientation(byte[] b, Segment seg) {
        if (seg.end - seg.start < 18 || b[seg.start + 4] != 'E' || b[seg.start + 5] != 'x' || b[seg.start + 6] != 'i'
                || b[seg.start + 7] != 'f') {
            return 1;
        }
        int tiff = seg.start + 10;
        boolean little = b[tiff] == 'I';
        long ifdOffset = u32(b, tiff + 4, little);
        if (ifdOffset > seg.end) {
            return 1;
        }
        int ifd = tiff + (int) ifdOffset;
        if (ifd + 2 > seg.end) {
            return 1;
        }
        int count = u16(b, ifd, little);
        for (int i = 0; i < count; i++) {
            int entry = ifd + 2 + i * 12;
            if (entry + 12 > seg.end) {
                break;
            }
            if (u16(b, entry, little) == 0x0112) {
                int value = u16(b, entry + 8, little);
                return value >= 1 && value <= 8 ? value : 1;
            }
        }
        return 1;
    }

    private static int u8(byte[] b, int at) {
        return b[at] & 0xFF;
    }

    private static int u16(byte[] b, int at, boolean little) {
        return little ? u8(b, at) | u8(b, at + 1) << 8 : u8(b, at) << 8 | u8(b, at + 1);
    }

    private static long u32(byte[] b, int at, boolean little) {
        long value = little
                ? (long) u8(b, at) | (long) u8(b, at + 1) << 8 | (long) u8(b, at + 2) << 16 | (long) u8(b, at + 3) << 24
                : (long) u8(b, at) << 24 | (long) u8(b, at + 1) << 16 | (long) u8(b, at + 2) << 8 | u8(b, at + 3);
        return value & 0xFFFFFFFFL;
    }
}
