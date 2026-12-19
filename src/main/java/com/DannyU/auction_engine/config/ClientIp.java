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
        String cloudflare = request.getHeader("CF-Connecting-IP");
        if (cloudflare != null && !cloudflare.isBlank()) {
            return cloudflare.trim();
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        return forwarded != null && !forwarded.isBlank() ? forwarded.split(",")[0].trim() : request.getRemoteAddr();
    }
}
