package com.DannyU.auction_engine.service;

import java.util.Deque;
import java.util.Map;

// The in-memory rate limiters keep, per key (user, IP...), the times of the recent requests. Keys that saw nothing
// within their window are dropped by the owner's scheduled clean-up, otherwise the maps would only ever grow (and a
// client that invents a new key, e.g. a fake X-Forwarded-For, for every request could fill the memory).
final class RateWindows {

    private RateWindows() {
    }

    static void forgetIdle(Map<String, Deque<Long>> windows, long windowMs) {
        long now = System.currentTimeMillis();
        windows.entrySet().removeIf(entry -> {
            synchronized (entry.getValue()) {
                return entry.getValue().isEmpty() || now - entry.getValue().peekLast() > windowMs;
            }
        });
    }
}
