package com.DannyU.auction_engine.service;

import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;
import java.util.zip.CRC32;

import static org.assertj.core.api.Assertions.assertThat;

// The pure rules behind the security fixes (no Spring context needed)
class SecurityRulesTest {

    @Test
    void feedbackKeepsOnlyPathsOnThisSite() {
        assertThat(PilotService.sitePath("/items/12")).isEqualTo("/items/12");
        assertThat(PilotService.sitePath("https://evil.ro/login")).isEqualTo("/");
        assertThat(PilotService.sitePath("//evil.ro")).isEqualTo("/");
        assertThat(PilotService.sitePath("/\\evil.ro")).isEqualTo("/");
        assertThat(PilotService.sitePath("javascript:alert(1)")).isEqualTo("/");
        assertThat(PilotService.sitePath(null)).isEqualTo("/");
    }

    @Test
    void pushGoesOnlyToBrowserPushServices() {
        assertThat(PushNotificationService.isPushServiceUrl("https://fcm.googleapis.com/fcm/send/abc")).isTrue();
        assertThat(PushNotificationService.isPushServiceUrl("https://updates.push.services.mozilla.com/wpush/v2/abc")).isTrue();
        assertThat(PushNotificationService.isPushServiceUrl("https://web.push.apple.com/abc")).isTrue();
        assertThat(PushNotificationService.isPushServiceUrl("http://fcm.googleapis.com/fcm/send/abc")).isFalse();
        assertThat(PushNotificationService.isPushServiceUrl("https://fcm.googleapis.com:8443/x")).isFalse();
        assertThat(PushNotificationService.isPushServiceUrl("https://user@fcm.googleapis.com/x")).isFalse();
        assertThat(PushNotificationService.isPushServiceUrl("https://evilfcm.googleapis.com.ro/x")).isFalse();
        assertThat(PushNotificationService.isPushServiceUrl("https://127.0.0.1/x")).isFalse();
        assertThat(PushNotificationService.isPushServiceUrl("not a url")).isFalse();
    }

    @Test
    void decompressionBombsAreRefusedBeforeDecoding() throws Exception {
        byte[] normal = png(120, 80);
        assertThat(ImageDimensions.acceptable(normal)).isTrue();
        // A tiny file whose header claims 30000 x 30000 pixels (3.6 GB once decoded)
        assertThat(ImageDimensions.acceptable(withSize(normal, 30_000, 30_000))).isFalse();
        assertThat(ImageDimensions.acceptable(withSize(normal, 9_000, 9_000))).isFalse(); // 81 megapixels
        assertThat(ThumbnailService.resize(withSize(normal, 30_000, 30_000))).isNull();
    }

    private static byte[] png(int width, int height) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB), "png", out);
        return out.toByteArray();
    }

    // Rewrites the width and height in the PNG header (IHDR, right after the 8-byte signature) and fixes its CRC
    private static byte[] withSize(byte[] png, int width, int height) {
        byte[] copy = png.clone();
        ByteBuffer buffer = ByteBuffer.wrap(copy);
        buffer.putInt(16, width);
        buffer.putInt(20, height);
        CRC32 crc = new CRC32();
        crc.update(copy, 12, 17); // "IHDR" + 13 bytes of data
        buffer.putInt(29, (int) crc.getValue());
        return copy;
    }
}
