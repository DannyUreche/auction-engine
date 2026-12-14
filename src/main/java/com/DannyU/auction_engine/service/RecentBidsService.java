package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Category;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

// The latest bids of the whole site (home hero, market strip, LIVE tape). Every open tab asks for them again after
// each live bid, so they are kept in memory until the next bid instead of being read for every tab: the old answer
// loaded 40 bids with their whole listings and bidders (~50 KB out of the database per tab and bid). Only what the
// page shows is read, in one query.
@Service
@RequiredArgsConstructor
public class RecentBidsService {

    static final int MAX = 40;
    private static final long MAX_AGE_MILLIS = 10 * 60_000;   // demo data adds bids without live events

    private final JdbcTemplate jdbc;

    public record Bidder(String username) {
    }

    public record ItemRef(Integer id, String name, Category category, String imageUrl) {
    }

    public record RecentBid(Integer id, BigDecimal amount, LocalDateTime createdAt, boolean automatic, Bidder bidder, ItemRef item) {
    }

    private volatile List<RecentBid> cached;
    private volatile long cachedAt;
    // bumped by every forget: a list read while a bid committed is used once but not kept
    private final java.util.concurrent.atomic.AtomicLong generation = new java.util.concurrent.atomic.AtomicLong();

    public List<RecentBid> latest(int limit) {
        List<RecentBid> bids = fresh();
        if (bids == null) {
            // every open tab asks right after the same live bid: one of them reads, the others wait for its answer
            synchronized (this) {
                bids = fresh();
                if (bids == null) {
                    long before = generation.get();
                    bids = load();
                    if (generation.get() == before) {
                        cached = bids;
                        cachedAt = System.currentTimeMillis();
                    }
                }
            }
        }
        return bids.stream().limit(Math.max(1, Math.min(MAX, limit))).toList();
    }

    private List<RecentBid> fresh() {
        List<RecentBid> bids = cached;
        return bids != null && System.currentTimeMillis() - cachedAt <= MAX_AGE_MILLIS ? bids : null;
    }

    private List<RecentBid> load() {
        return jdbc.query("""
                SELECT b.id, b.amount, b.created_at, b.automatic, u.username, i.id, i.name, i.category,
                       (SELECT p.image_filename FROM item_photos p WHERE p.item_id = i.id AND p.position = 0)
                FROM bids b JOIN users u ON u.id = b.bidder_id JOIN items i ON i.id = b.item_id
                ORDER BY b.created_at DESC, b.id DESC LIMIT ?""", (rs, i) -> new RecentBid(rs.getInt(1), rs.getBigDecimal(2),
                rs.getTimestamp(3).toLocalDateTime(), rs.getBoolean(4), new Bidder(rs.getString(5)),
                new ItemRef(rs.getInt(6), rs.getString(7), Category.valueOf(rs.getString(8)),
                        rs.getString(9) == null ? null : "/api/images/" + rs.getString(9))), MAX);
    }

    // A new bid or a deleted listing (its bids go with it): read again on the next request. Before the live event
    // goes out to the browsers (AuctionEventService), which ask for the list as soon as they get it.
    @org.springframework.core.annotation.Order(org.springframework.core.Ordered.HIGHEST_PRECEDENCE)
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onAuctionEvent(AuctionEvent event) {
        if ("bid".equals(event.type()) || "deleted".equals(event.type())) {
            forget();
        }
    }

    public void forget() {
        generation.incrementAndGet();
        cached = null;
    }
}
