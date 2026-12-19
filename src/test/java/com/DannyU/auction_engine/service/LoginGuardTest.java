package com.DannyU.auction_engine.service;

import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

// The email forms take any address, and the per-IP limit can be dodged with a made-up X-Forwarded-For:
// the addresses kept in memory must not grow without end
class LoginGuardTest {

    @Test
    void aFloodOfMadeUpAddressesStopsAtTheCeiling() {
        LoginGuard guard = new LoginGuard();
        for (int i = 0; i < LoginGuard.MAX_KEYS; i++) {
            assertTrue(guard.allowEmail("flood" + i + "@test.ro"));
        }
        // past the ceiling a new address gets no email (the form answers the same), a known one is counted as before
        assertFalse(guard.allowEmail("nou@test.ro"));
        assertTrue(guard.allowEmail("flood1@test.ro"));
        assertTrue(guard.allowEmail("flood1@test.ro"));
        assertFalse(guard.allowEmail("flood1@test.ro"));
    }
}
