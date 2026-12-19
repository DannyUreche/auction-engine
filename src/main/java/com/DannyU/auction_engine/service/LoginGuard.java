package com.DannyU.auction_engine.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.LongSupplier;

// Brute-force protection that doesn't depend on the client's IP address. The per-IP limit (AuthRateLimitFilter) reads
// X-Forwarded-For, which a client can fill with anything, so it can't stop a determined attacker on its own. Here the
// limits follow the target instead:
//   - wrong passwords per account (login and the blocked-account appeal, which also checks the password): 10 / 15 min
//   - wrong two-factor codes per account: 5 / 15 min (a 6-digit code can't be guessed in 5 tries)
//   - emails per address (password reset, verification link, login code): 3 / hour, so nobody can flood an inbox
// A successful login clears its counter. Kept in memory (one instance), cleaned every 10 minutes.
@Component
public class LoginGuard {

    static final int MAX_PASSWORD_FAILURES = 10;
    static final int MAX_CODE_FAILURES = 5;
    static final long FAILURE_WINDOW_MS = 15 * 60_000;
    static final int MAX_EMAILS = 3;
    static final long EMAIL_WINDOW_MS = 60 * 60_000;
    // Wrong passwords for names that have no account are counted too (otherwise the lock would tell which accounts
    // exist), so made-up names add entries. Past this many the expired ones go, then the tenth idle the longest: memory
    // stays at a few MB, and wiping a real account's counter this way takes thousands of new names per guess
    static final int MAX_KEYS = 20_000;
    // No username (50) or email address (254) is longer: the rest of a longer text is cut, so a megabyte "username"
    // typed into the login form doesn't stay in memory for 15 minutes
    static final int MAX_KEY_LENGTH = 254;

    public static class TooManyAttemptsException extends RuntimeException {
        public TooManyAttemptsException(String message) {
            super(message);
        }
    }

    private final Map<String, Deque<Long>> events = new ConcurrentHashMap<>();
    // the clock, replaced in tests
    LongSupplier clock = System::currentTimeMillis;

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

    // true = this address may get one more email now (and it is counted); false = skip it quietly. Asked only for
    // addresses that have an account (the forms answer the same either way), so made-up addresses take no room here
    public boolean allowEmail(String email) {
        Deque<Long> times = timesFor("email:" + key(email));
        long now = clock.getAsLong();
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
        long now = clock.getAsLong();
        synchronized (times) {
            prune(times, now, window);
            if (times.size() >= max) {
                long waitMs = window - (now - times.peekFirst());
                throw new TooManyAttemptsException(String.format(message, Math.max(1, (waitMs + 59_999) / 60_000)));
            }
        }
    }

    private void record(String key, long window) {
        Deque<Long> times = timesFor(key);
        long now = clock.getAsLong();
        synchronized (times) {
            prune(times, now, window);
            times.addLast(now);
        }
    }

    private Deque<Long> timesFor(String key) {
        Deque<Long> times = events.get(key);
        if (times != null) {
            return times;
        }
        if (events.size() >= MAX_KEYS) {
            makeRoom();
        }
        return events.computeIfAbsent(key, k -> new ArrayDeque<>());
    }

    // The map is full: the expired entries go first and, when that isn't enough, the tenth that saw nothing the longest
    private synchronized void makeRoom() {
        if (events.size() < MAX_KEYS) {
            return; // another request made room meanwhile
        }
        cleanUp();
        int excess = events.size() - MAX_KEYS * 9 / 10;
        if (excess <= 0) {
            return;
        }
        List<Map.Entry<String, Long>> byLastUse = new ArrayList<>(events.size());
        events.forEach((key, times) -> {
            synchronized (times) {
                byLastUse.add(Map.entry(key, times.isEmpty() ? 0L : times.peekLast()));
            }
        });
        byLastUse.sort(Map.Entry.comparingByValue());
        byLastUse.subList(0, Math.min(excess, byLastUse.size())).forEach(entry -> events.remove(entry.getKey()));
    }

    int size() {
        return events.size();
    }

    private static void prune(Deque<Long> times, long now, long window) {
        while (!times.isEmpty() && now - times.peekFirst() > window) {
            times.pollFirst();
        }
    }

    private static String key(String value) {
        String key = value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
        return key.length() > MAX_KEY_LENGTH ? key.substring(0, MAX_KEY_LENGTH) : key;
    }

    @Scheduled(fixedRate = 600_000)
    public void cleanUp() {
        long now = clock.getAsLong();
        events.entrySet().removeIf(entry -> {
            long window = entry.getKey().startsWith("email:") ? EMAIL_WINDOW_MS : FAILURE_WINDOW_MS;
            synchronized (entry.getValue()) {
                return entry.getValue().isEmpty() || now - entry.getValue().peekLast() > window;
            }
        });
    }
}
