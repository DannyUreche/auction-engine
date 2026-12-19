package com.DannyU.auction_engine.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

// Per-account ceilings for actions that store a row each time (a script with one account could otherwise make tens of
// thousands): far above what a real user does, kept in memory so checking them costs the database nothing
@Service
public class AccountLimits {

    private static final long HOUR = 3_600_000L;
    private static final long DAY = 24 * HOUR;

    private final Map<String, Deque<Long>> windows = new ConcurrentHashMap<>();

    // Counts one more `action` by `username`, or refuses it (429) past `perHour` in the last hour or `perDay` in the last day
    public void check(String action, String username, int perHour, int perDay, String message) {
        long now = System.currentTimeMillis();
        Deque<Long> times = windows.computeIfAbsent(action + ":" + username, key -> new ArrayDeque<>());
        synchronized (times) {
            while (!times.isEmpty() && now - times.peekFirst() > DAY) {
                times.pollFirst();
            }
            long lastHour = times.stream().filter(at -> now - at <= HOUR).count();
            if (lastHour >= perHour || times.size() >= perDay) {
                throw new LoginGuard.TooManyAttemptsException(message);
            }
            times.addLast(now);
        }
    }

    @Scheduled(fixedDelay = 600_000)
    public void forgetIdle() {
        RateWindows.forgetIdle(windows, DAY);
    }
}
