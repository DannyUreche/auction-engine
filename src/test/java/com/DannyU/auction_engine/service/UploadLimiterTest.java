package com.DannyU.auction_engine.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

class UploadLimiterTest {

    @Test
    void oneAccountCanUploadOnlySoManyPhotosAnHour() {
        UploadLimiter limiter = new UploadLimiter();
        for (int i = 0; i < UploadLimiter.PER_ACCOUNT_PER_HOUR; i++) {
            limiter.check("vanzator", 1000);
        }
        assertThrows(LoginGuard.TooManyAttemptsException.class, () -> limiter.check("vanzator", 1000));
        // other accounts are not affected
        assertDoesNotThrow(() -> limiter.check("altcineva", 1000));
    }

    @Test
    void theWholeSiteHasADailyUploadBudget() {
        UploadLimiter limiter = new UploadLimiter();
        long photo = 5L * 1024 * 1024;
        long fits = UploadLimiter.SITE_BYTES_PER_DAY / photo;
        for (int i = 0; i < fits; i++) {
            limiter.check("cont" + i, photo);
        }
        assertThrows(LoginGuard.TooManyAttemptsException.class, () -> limiter.check("inca-unul", photo));
    }
}
