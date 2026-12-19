package com.DannyU.auction_engine.service;

import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;

@Service
public class JwtService {

    private final SecretKey key;
    private final long expirationMs;

    // Secretul vine din configurare (local.properties sau variabila JWT_SECRET), nu din cod
    public JwtService(@Value("${jwt.secret}") String secret,
                      @Value("${jwt.expiration-ms}") long expirationMs) {
        if (secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("jwt.secret trebuie sa aiba minim 32 de caractere!");
        }
        this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
        this.expirationMs = expirationMs;
    }

    public String generateToken(String username) {
        return Jwts.builder()
                .subject(username)
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + expirationMs))
                .signWith(key)
                .compact();
    }

    // Login tokens carry a short fingerprint of the account's password hash ("pv"): when the password changes (reset,
    // account deletion), every token issued before stops working - a stolen session doesn't survive a new password
    public String generateToken(String username, String passwordHash) {
        return Jwts.builder()
                .subject(username)
                .claim("pv", passwordFingerprint(passwordHash))
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + expirationMs))
                .signWith(key)
                .compact();
    }

    static String passwordFingerprint(String passwordHash) {
        try {
            byte[] digest = java.security.MessageDigest.getInstance("SHA-256").digest(String.valueOf(passwordHash).getBytes(StandardCharsets.UTF_8));
            return java.util.HexFormat.of().formatHex(digest, 0, 8);
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    // As isTokenValid, and the password fingerprint (when the token has one) must match the current password
    public boolean isTokenValid(String token, String username, String currentPasswordHash) {
        if (!isTokenValid(token, username)) {
            return false;
        }
        Object fingerprint = extractAllClaims(token).get("pv");
        return fingerprint == null || java.security.MessageDigest.isEqual(
                fingerprint.toString().getBytes(StandardCharsets.UTF_8), passwordFingerprint(currentPasswordHash).getBytes(StandardCharsets.UTF_8));
    }

    // Short-lived ticket between the password and the 2FA code: signed like a login token but marked with a
    // purpose, so it is never accepted as a login token (isTokenValid rejects it)
    public String generateTwoFactorTicket(String username) {
        return Jwts.builder()
                .subject(username)
                .claim("purpose", "2fa")
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + 5 * 60 * 1000))
                .signWith(key)
                .compact();
    }

    // The username in a valid, unexpired 2FA ticket
    public String usernameFromTwoFactorTicket(String ticket) {
        try {
            Claims claims = extractAllClaims(ticket);
            if (!"2fa".equals(claims.get("purpose")) || claims.getExpiration().before(new Date())) {
                throw new IllegalArgumentException();
            }
            return claims.getSubject();
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("Sesiunea de conectare a expirat. Introdu din nou parola.");
        }
    }

    // A tab's live event stream (/api/events?me=...) can't send the Authorization header (EventSource), so /users/me
    // hands out this ticket: with it the stream also carries the user's own pings (notification, message, typing,
    // read), which go to nobody else. It has a purpose, so it is never accepted as a login token
    public String generateEventTicket(String username) {
        return Jwts.builder()
                .subject(username)
                .claim("purpose", "events")
                .issuedAt(new Date())
                .expiration(new Date(System.currentTimeMillis() + expirationMs))
                .signWith(key)
                .compact();
    }

    // The username in a valid, unexpired event ticket, else null (the stream then carries only the public events)
    public String usernameFromEventTicket(String ticket) {
        if (ticket == null || ticket.isBlank() || ticket.length() > 2000) {
            return null;
        }
        try {
            Claims claims = extractAllClaims(ticket);
            return "events".equals(claims.get("purpose")) && claims.getExpiration().after(new Date()) ? claims.getSubject() : null;
        } catch (RuntimeException e) {
            return null;
        }
    }

    public String extractUsername(String token) {
        return extractAllClaims(token).getSubject();
    }

    public boolean isTokenValid(String token, String username) {
        final String extractedUsername = extractUsername(token);
        return extractedUsername.equals(username) && !isTokenExpired(token) && extractAllClaims(token).get("purpose") == null;
    }

    private boolean isTokenExpired(String token) {
        return extractAllClaims(token).getExpiration().before(new Date());
    }

    private Claims extractAllClaims(String token) {
        return Jwts.parser()
                .verifyWith(key)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }
}
