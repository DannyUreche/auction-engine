package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.ItemImage;
import com.DannyU.auction_engine.repository.ItemImageRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import javax.imageio.ImageIO;
import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

// Photos are stored without their metadata (GPS), upright and at most 2048 px; small upright JPEGs keep every pixel
@SpringBootTest
@Transactional
class PhotoOptimizerTest {

    @Autowired
    private PhotoOptimizer photoOptimizer;
    @Autowired
    private ItemImageRepository itemImageRepository;
    @Autowired
    private EntityManager entityManager;

    @Test
    void aSmallUprightPhotoKeepsEveryByteExceptItsMetadata() throws IOException {
        byte[] plain = jpeg(halves(800, 600), 0.9f);
        byte[] withGps = withExif(plain, 1);

        byte[] stored = PhotoOptimizer.optimize(withGps);

        assertThat(stored).isEqualTo(plain); // the compressed picture is copied byte for byte
        assertThat(new String(stored, StandardCharsets.ISO_8859_1)).doesNotContain("Exif").doesNotContain("GPS-HOME");
        assertThat(PhotoOptimizer.optimize(plain)).isSameAs(plain);
    }

    @Test
    void aSidewaysPhotoIsTurnedUpright() throws IOException {
        // Camera sensor picture 400 x 300, left half red; EXIF 6 = show it turned 90 degrees clockwise
        byte[] sideways = withExif(jpeg(halves(400, 300), 0.95f), 6);

        byte[] stored = PhotoOptimizer.optimize(sideways);
        BufferedImage upright = ImageIO.read(new ByteArrayInputStream(stored));

        assertThat(upright.getWidth()).isEqualTo(300);
        assertThat(upright.getHeight()).isEqualTo(400);
        assertThat(isRed(upright.getRGB(150, 60))).isTrue();  // the left half is now on top
        assertThat(isRed(upright.getRGB(150, 340))).isFalse();
        assertThat(JpegMetadata.info(stored).orientation()).isEqualTo(1);
        assertThat(new String(stored, StandardCharsets.ISO_8859_1)).doesNotContain("GPS-HOME");
    }

    @Test
    void aBigCameraPhotoIsSavedAt2048Pixels() throws IOException {
        byte[] big = withExif(jpeg(halves(4000, 3000), 0.92f), 1);

        byte[] stored = PhotoOptimizer.optimize(big);
        BufferedImage image = ImageIO.read(new ByteArrayInputStream(stored));

        assertThat(image.getWidth()).isEqualTo(2048);
        assertThat(image.getHeight()).isEqualTo(1536);
        assertThat(stored.length).isLessThan(big.length);
        assertThat(new String(stored, StandardCharsets.ISO_8859_1)).doesNotContain("GPS-HOME");
    }

    @Test
    void otherFormatsAreLeftAlone() throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(halves(300, 200), "png", out);
        byte[] png = out.toByteArray();
        assertThat(PhotoOptimizer.optimize(png)).isSameAs(png);
    }

    @Test
    void thumbnailsOfSidewaysPhotosAreUpright() throws IOException {
        byte[] sideways = withExif(jpeg(halves(1600, 1200), 0.9f), 6);
        BufferedImage thumb = ImageIO.read(new ByteArrayInputStream(ThumbnailService.resize(sideways)));
        assertThat(thumb.getWidth()).isEqualTo(ThumbnailService.WIDTH);
        assertThat(thumb.getHeight()).isEqualTo(640);
    }

    @Test
    void photosStoredBeforeAreCleanedInTheBackground() throws IOException {
        byte[] plain = jpeg(halves(640, 480), 0.9f);
        ItemImage old = new ItemImage();
        old.setFilename(UUID.randomUUID() + ".jpg");
        old.setContentType("image/jpeg");
        old.setData(withExif(plain, 1));
        old.setOptimized(false);
        itemImageRepository.saveAndFlush(old);
        entityManager.clear();

        photoOptimizer.optimizeStoredPhoto(old.getFilename());
        entityManager.clear();

        ItemImage cleaned = itemImageRepository.findById(old.getFilename()).orElseThrow();
        assertThat(cleaned.isOptimized()).isTrue();
        assertThat(cleaned.getData()).isEqualTo(plain);
    }

    // Left half red, right half blue, with a few lines so the JPEG isn't trivially flat
    private static BufferedImage halves(int width, int height) {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = image.createGraphics();
        g.setColor(new Color(220, 30, 30));
        g.fillRect(0, 0, width / 2, height);
        g.setColor(new Color(30, 60, 220));
        g.fillRect(width / 2, 0, width - width / 2, height);
        g.setColor(Color.WHITE);
        for (int y = 10; y < height; y += 37) {
            g.drawLine(0, y, width, y);
        }
        g.dispose();
        return image;
    }

    private static boolean isRed(int rgb) {
        Color c = new Color(rgb);
        return c.getRed() > 150 && c.getBlue() < 100;
    }

    private static byte[] jpeg(BufferedImage image, float quality) {
        return PhotoOptimizer.jpeg(image, quality);
    }

    // Inserts an APP1 EXIF segment (big endian TIFF, orientation + a fake GPS text) right after the APP0 segment
    private static byte[] withExif(byte[] jpeg, int orientation) {
        byte[] gps = "GPS-HOME 47.64N 26.25E".getBytes(StandardCharsets.ISO_8859_1);
        ByteArrayOutputStream tiff = new ByteArrayOutputStream();
        tiff.writeBytes(new byte[] {'M', 'M', 0, 42, 0, 0, 0, 8});
        tiff.writeBytes(new byte[] {0, 1}); // one entry
        tiff.writeBytes(new byte[] {0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, (byte) orientation, 0, 0});
        tiff.writeBytes(new byte[] {0, 0, 0, 0});
        tiff.writeBytes(gps);
        byte[] body = tiff.toByteArray();
        int length = 2 + 6 + body.length;

        int app0End = 4 + ((jpeg[4] & 0xFF) << 8 | (jpeg[5] & 0xFF));
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        out.write(jpeg, 0, app0End);
        out.writeBytes(new byte[] {(byte) 0xFF, (byte) 0xE1, (byte) (length >> 8), (byte) length, 'E', 'x', 'i', 'f', 0, 0});
        out.writeBytes(body);
        out.write(jpeg, app0End, jpeg.length - app0End);
        byte[] result = out.toByteArray();
        assertThat(JpegMetadata.info(result).orientation()).isEqualTo(orientation);
        assertThat(Arrays.equals(result, jpeg)).isFalse();
        return result;
    }
}
