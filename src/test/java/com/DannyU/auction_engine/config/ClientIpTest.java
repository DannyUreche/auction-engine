package com.DannyU.auction_engine.config;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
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

    // One IPv6 customer usually holds a whole /64: every address in it is the same visitor for the limits
    @Test
    void anIpv6VisitorCountsByItsWholeNetwork() {
        MockHttpServletRequest one = new MockHttpServletRequest();
        one.addHeader("CF-Connecting-IP", "2001:db8:1:2:aaaa:bbbb:cccc:dddd");
        MockHttpServletRequest sameNetwork = new MockHttpServletRequest();
        sameNetwork.addHeader("CF-Connecting-IP", "2001:0DB8:0001:0002::1");
        MockHttpServletRequest neighbour = new MockHttpServletRequest();
        neighbour.addHeader("CF-Connecting-IP", "2001:db8:1:3::1");

        assertEquals("2001:db8:1:2::/64", ClientIp.cloudflare(one));
        assertEquals(ClientIp.of(one), ClientIp.of(sameNetwork));
        assertNotEquals(ClientIp.of(one), ClientIp.of(neighbour));
        MockHttpServletRequest forwarded = new MockHttpServletRequest();
        forwarded.addHeader("X-Forwarded-For", "2001:db8:1:2::99, 10.0.0.1");
        assertEquals("2001:db8:1:2::/64", ClientIp.of(forwarded));

        // IPv4 stays as it is, an IPv4-mapped address becomes its IPv4, and what isn't an address is left alone
        // (never looked up as a host name)
        assertEquals("198.51.100.7", ClientIp.limitKey("198.51.100.7"));
        assertEquals("192.0.2.5", ClientIp.limitKey("::ffff:192.0.2.5"));
        assertEquals("abc:def", ClientIp.limitKey("abc:def"));
        assertEquals(".:", ClientIp.limitKey(".:"));
        assertEquals("evil.example:80", ClientIp.limitKey("evil.example:80"));
        assertNull(ClientIp.limitKey(null));
    }
}
