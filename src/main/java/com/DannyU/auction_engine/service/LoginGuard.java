package com.DannyU.auction_engine.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

// Brute-force protection that doesn't depend on the client's IP address. The per-IP limit (AuthRateLimitFilter) reads
// X-Forwarded-For, which a client can fill with anything, so it can't stop a determined attacker on its own. Here the
// limits follow the target instead:
//   - wrong passwords per account (login and the blocked-account appeal, which also checks the password): 10 / 15 min
//   - wrong two-factor codes per account: 5 / 15 min (a 6-digit code can't be guessed in 5 tries)
//   - emails per address (password reset, verification link): 3 / hour, so nobody can flood an inbox
// A successful login clears its counter. Kept in memory (one instance), cleaned every 10 minutes.
@Component
public class LoginGuard {

    static final int MAX_PASSWORD_FAILURES = 10;
    static final int MAX_CODE_FAILURES = 5;
    static final long FAILURE_WINDOW_MS = 15 * 60_000;
    static final int MAX_EMAILS = 3;
    static final long EMAIL_WINDOW_MS = 60 * 60_000;
    // Every address typed into the email forms stays here for an hour, and the per-IP limit can be dodged with a
    // made-up X-Forwarded-For: past this many entries (~20 MB) a new address gets no email instead of more memory
    static final int MAX_KEYS = 100_000;

    public static class TooManyAttemptsException extends RuntimeException {
        public TooManyAttemptsException(String message) {
            super(message);
        }
    }

    private final Map<String, Deque<Long>> events = new ConcurrentHashMap<>();

    // ---------- Passwords ----------

    public void checkPassword(String username) {
        check("password:" + key(username), MAX_PASSWORD_FAILURES, FAILURE_WINDOW_MS,
                "Prea multe incercari gresite pentru acest cont. Asteapta %d minute sau intra cu passkey / Google.");
    }

    public void passwordFailed(String username) {
        record("password:" + key(username), FAILURE_WINDOW_MS);
    }

    public void passwordSucceeded(String username) {
        events.remove("password:" + key(username));
    }

    // ---------- Two-factor codes ----------

    public void checkCode(String username) {
        check("code:" + key(username), MAX_CODE_FAILURES, FAILURE_WINDOW_MS,
                "Prea multe coduri gresite. Asteapta %d minute si incearca din nou.");
    }

    public void codeFailed(String username) {
        record("code:" + key(username), FAILURE_WINDOW_MS);
    }

    public void codeSucceeded(String username) {
        events.remove("code:" + key(username));
    }

    // ---------- Emails ----------

    // true = this address may get one more email now (and it is counted); false = skip it quietly
    public boolean allowEmail(String email) {
        String key = "email:" + key(email);
        if (events.size() >= MAX_KEYS && !events.containsKey(key)) {
            cleanUp();
            if (events.size() >= MAX_KEYS) {
                return false;
            }
        }
        Deque<Long> times = events.computeIfAbsent(key, k -> new ArrayDeque<>());
        long now = System.currentTimeMillis();
        synchronized (times) {
            prune(times, now, EMAIL_WINDOW_MS);
            if (times.size() >= MAX_EMAILS) {
                return false;
            }
            times.addLast(now);
            return true;
        }
    }

    // ---------- Internals ----------

    private void check(String key, int max, long window, String message) {
        Deque<Long> times = events.get(key);
        if (times == null) {
            return;
        }
        long now = System.currentTimeMillis();
        synchronized (times) {
            prune(times, now, window);
            if (times.size() >= max) {
                long waitMs = window - (now - times.peekFirst());
                throw new TooManyAttemptsException(String.format(message, Math.max(1, (waitMs + 59_999) / 60_000)));
            }
        }
    }

    private void record(String key, long window) {
        Deque<Long> times = events.computeIfAbsent(key, k -> new ArrayDeque<>());
        long now = System.currentTimeMillis();
        synchronized (times) {
            prune(times, now, window);
            times.addLast(now);
        }
    }

    private static void prune(Deque<Long> times, long now, long window) {
        while (!times.isEmpty() && now - times.peekFirst() > window) {
            times.pollFirst();
        }
    }

    private static String key(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }

    @Scheduled(fixedRate = 600_000)
    public void cleanUp() {
        long now = System.currentTimeMillis();
        events.entrySet().removeIf(entry -> {
            long window = entry.getKey().startsWith("email:") ? EMAIL_WINDOW_MS : FAILURE_WINDOW_MS;
            synchronized (entry.getValue()) {
                return entry.getValue().isEmpty() || now - entry.getValue().peekLast() > window;
            }
        });
    }
}
