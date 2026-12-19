package com.DannyU.auction_engine.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

// Behind Cloudflare the visitor's address is the one Cloudflare wrote, not the first X-Forwarded-For value the client chose
class ClientIpTest {

    @Test
    void cloudflaresAddressWinsOverAMadeUpForwardedFor() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("X-Forwarded-For", "1.2.3.4, 198.51.100.7");
        request.addHeader("CF-Connecting-IP", "198.51.100.7");
        assertEquals("198.51.100.7", ClientIp.of(request));
    }

    @Test
    void withoutCloudflareTheFirstForwardedValueOrTheSocketIsUsed() {
        MockHttpServletRequest forwarded = new MockHttpServletRequest();
        forwarded.addHeader("X-Forwarded-For", "203.0.113.9, 10.0.0.1");
        assertEquals("203.0.113.9", ClientIp.of(forwarded));

        MockHttpServletRequest direct = new MockHttpServletRequest();
        direct.setRemoteAddr("192.0.2.5");
        assertEquals("192.0.2.5", ClientIp.of(direct));
    }

    @Test
    void onlyCloudflaresHeaderCountsAsACloudflareAddress() {
        MockHttpServletRequest viaCloudflare = new MockHttpServletRequest();
        viaCloudflare.addHeader("CF-Connecting-IP", " 198.51.100.7 ");
        assertEquals("198.51.100.7", ClientIp.cloudflare(viaCloudflare));

        MockHttpServletRequest forwarded = new MockHttpServletRequest();
        forwarded.addHeader("X-Forwarded-For", "203.0.113.9");
        assertNull(ClientIp.cloudflare(forwarded));
        assertNull(ClientIp.cloudflare(new MockHttpServletRequest()));
    }
}
