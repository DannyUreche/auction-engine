package com.DannyU.auction_engine.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

// Photos are stored in the database (1 GB on the free plan, and writes fail once it is full) and anyone can open
// accounts, so uploads are capped per account and site-wide: far above what real sellers send, low enough that a flood
// needs days to fill the database (the admins get an email at 50% of the space)
@Service
public class UploadLimiter {

    static final int PER_ACCOUNT_PER_HOUR = 60;
    static final int PER_ACCOUNT_PER_DAY = 150;
    static final long SITE_BYTES_PER_DAY = 300L * 1024 * 1024;
    private static final long HOUR = 3_600_000L;
    private static final long DAY = 24 * HOUR;

    private final Map<String, Deque<Long>> perAccount = new ConcurrentHashMap<>();
    // Bytes per hour of the last day, in 24 slots (slot = hour number % 24)
    private final long[] slotBytes = new long[24];
    private final long[] slotHour = new long[24];

    public void check(String username, long bytes) {
        long now = System.currentTimeMillis();
        Deque<Long> mine = perAccount.computeIfAbsent(username, key -> new ArrayDeque<>());
        synchronized (mine) {
            while (!mine.isEmpty() && now - mine.peekFirst() > DAY) {
                mine.pollFirst();
            }
            long lastHour = mine.stream().filter(at -> now - at <= HOUR).count();
            if (lastHour >= PER_ACCOUNT_PER_HOUR || mine.size() >= PER_ACCOUNT_PER_DAY) {
                throw new LoginGuard.TooManyAttemptsException("Ai incarcat foarte multe poze. Incearca din nou mai tarziu.");
            }
            reserveSiteBytes(now, Math.max(0, bytes));
            mine.addLast(now);
        }
    }

    private synchronized void reserveSiteBytes(long now, long bytes) {
        long hour = now / HOUR;
        long used = 0;
        for (int i = 0; i < 24; i++) {
            if (hour - slotHour[i] < 24) {
                used += slotBytes[i];
            }
        }
        if (used + bytes > SITE_BYTES_PER_DAY) {
            throw new LoginGuard.TooManyAttemptsException("Se incarca foarte multe poze acum. Incearca din nou mai tarziu.");
        }
        int slot = (int) (hour % 24);
        if (slotHour[slot] != hour) {
            slotHour[slot] = hour;
            slotBytes[slot] = 0;
        }
        slotBytes[slot] += bytes;
    }

    @Scheduled(fixedDelay = 600_000)
    public void forgetIdle() {
        RateWindows.forgetIdle(perAccount, DAY);
    }
}
