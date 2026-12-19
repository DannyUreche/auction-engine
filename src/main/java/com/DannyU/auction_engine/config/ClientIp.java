package com.DannyU.auction_engine.config;

import jakarta.servlet.http.HttpServletRequest;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.regex.Pattern;

// The visitor's address for the per-IP limits. In production Cloudflare sits in front of Render and sets
// CF-Connecting-IP itself (a value sent by the client is replaced), while the first X-Forwarded-For value is whatever
// the client wrote there. Without Cloudflare (locally, in tests) the old rule applies: the first X-Forwarded-For value,
// else the socket address. Either way the site-wide ceilings stay, since a request that skips Cloudflare could still
// carry a made-up header. An IPv6 address counts by its /64 network (limitKey).
public final class ClientIp {

    // Starts with a hex digit or ':' and has a ':': InetAddress then parses it as a literal or refuses it, and never
    // asks DNS (a string starting with anything else would be looked up as a host name)
    private static final Pattern IPV6_LITERAL = Pattern.compile("[0-9A-Fa-f:][0-9A-Fa-f:.]{1,44}");

    private ClientIp() {
    }

    public static String of(HttpServletRequest request) {
        String cloudflare = cloudflare(request);
        if (cloudflare != null) {
            return cloudflare;
        }
        String forwarded = request.getHeader("X-Forwarded-For");
        return limitKey(forwarded != null && !forwarded.isBlank() ? forwarded.split(",")[0].trim() : request.getRemoteAddr());
    }

    // The address Cloudflare saw, or null when the request didn't come through Cloudflare (locally, in CI, Render's own
    // health check): the per-address limits that would get in the way of a test run or the load test use only this
    public static String cloudflare(HttpServletRequest request) {
        String cloudflare = request.getHeader("CF-Connecting-IP");
        return cloudflare != null && !cloudflare.isBlank() ? limitKey(cloudflare.trim()) : null;
    }

    // What a per-address limit counts: an IPv4 address as it is, an IPv6 address by its /64 network ("2001:db8:1:2::/64").
    // A home connection or a phone usually gets a whole /64 (2^64 addresses), so counting single IPv6 addresses let
    // anyone take a new address for every request and walk past every limit. Anything else is returned unchanged.
    static String limitKey(String address) {
        if (address == null || address.indexOf(':') < 0 || !IPV6_LITERAL.matcher(address).matches()) {
            return address;
        }
        try {
            InetAddress parsed = InetAddress.getByName(address);
            byte[] bytes = parsed.getAddress();
            if (bytes.length != 16) {
                return parsed.getHostAddress(); // an IPv4-mapped address (::ffff:192.0.2.5)
            }
            StringBuilder key = new StringBuilder();
            for (int i = 0; i < 8; i += 2) {
                key.append(Integer.toHexString(((bytes[i] & 0xff) << 8) | (bytes[i + 1] & 0xff))).append(':');
            }
            return key.append(":/64").toString();
        } catch (UnknownHostException e) {
            return address;
        }
    }
}
