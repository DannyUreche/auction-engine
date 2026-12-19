package com.DannyU.auction_engine.config;

import jakarta.servlet.http.HttpServletRequest;

// The visitor's address for the per-IP limits. In production Cloudflare sits in front of Render and sets
// CF-Connecting-IP itself (a value sent by the client is replaced), while the first X-Forwarded-For value is whatever
// the client wrote there. Without Cloudflare (locally, in tests) the old rule applies: the first X-Forwarded-For value,
// else the socket address. Either way the site-wide ceilings stay, since a request that skips Cloudflare could still
// carry a made-up header.
public final class ClientIp {

    private ClientIp() {
    }

    public static String of(HttpServletRequest request) {
        String cloudflare = cloudflare(request);
        if (cloudflare != null) {
            return cloudflare;
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        return forwarded != null && !forwarded.isBlank() ? forwarded.split(",")[0].trim() : request.getRemoteAddr();
    }

    // The address Cloudflare saw, or null when the request didn't come through Cloudflare (locally, in CI, Render's own
    // health check): the per-address limits that would get in the way of a test run or the load test use only this
    public static String cloudflare(HttpServletRequest request) {
        String cloudflare = request.getHeader("CF-Connecting-IP");
        return cloudflare != null && !cloudflare.isBlank() ? cloudflare.trim() : null;
    }
}
