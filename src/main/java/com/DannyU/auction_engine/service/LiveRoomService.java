package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.LiveComment;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.LiveCommentRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.LongSupplier;

// Live auction room: who is watching an item right now (each open page sends a heartbeat every 15 s with a
// random id of the tab) and the public live chat. Presence is kept in memory (one instance on Render).
@Service
@RequiredArgsConstructor
public class LiveRoomService {

    static final long PRESENCE_TTL_MS = 45_000;
    static final long COMMENT_INTERVAL_MS = 3_000;
    // Comments are kept, so besides the pause between messages one account may write at most this many an hour
    static final int COMMENTS_PER_HOUR = 120;

    private final ItemRepository itemRepository;
    private final UserRepository userRepository;
    private final LiveCommentRepository liveCommentRepository;
    private final ApplicationEventPublisher events;
    private final EntityManager entityManager;
    private final org.springframework.jdbc.core.JdbcTemplate jdbc;
    private final com.DannyU.auction_engine.repository.WatchedItemRepository watchedItemRepository;
    private final InterestService interestService;

    // itemId -> (tab id -> last heartbeat)
    private final Map<Integer, Map<String, Long>> viewers = new ConcurrentHashMap<>();
    // all tabs counted on every listing (kept up to date as tabs come and go, counted again every 30 s)
    private final AtomicInteger openTabs = new AtomicInteger();
    // the clock, replaced in tests
    LongSupplier clock = System::currentTimeMillis;
    private final Map<String, Long> lastComment = new ConcurrentHashMap<>();
    // item -> its seller's username (a listing's seller never changes) and item -> [watchers, when counted]: every
    // open item page sends a heartbeat every 15 s, which loaded the whole listing and counted its watchers each time
    private final Map<Integer, String> sellers = new ConcurrentHashMap<>();
    private final Map<Integer, long[]> watcherCounts = new ConcurrentHashMap<>();
    static final long WATCHERS_TTL_MS = 60_000;
    static final int MAX_CACHED = 5000;
    // Tabs counted per listing: the endpoint is public and every new random session id would otherwise take memory and
    // write a view to the database (keeping the free database awake); past this a new tab is not counted
    static final int MAX_TABS_PER_ITEM = 300;
    // ... and on all listings together: 300 made-up tabs on each of a few thousand listings would otherwise hold
    // hundreds of MB (stale tabs were dropped only when that same listing got another heartbeat)
    static final int MAX_TABS_TOTAL = 20_000;

    // Registers a heartbeat and returns how many tabs are watching. The first heartbeat of a tab counts as a
    // view (except the seller's own visits). Not one transaction: opening one takes a database connection, and an
    // anonymous visitor's later heartbeats need no database at all (the free database can sleep meanwhile).
    public int heartbeat(Integer itemId, String session, String username) {
        if (session == null || session.isBlank() || session.length() > 64) {
            throw new IllegalArgumentException("Sesiune invalida!");
        }
        String seller = sellerOf(itemId);
        long now = clock.getAsLong();
        Map<String, Long> tabs = viewers.computeIfAbsent(itemId, key -> new ConcurrentHashMap<>());
        dropClosedTabs(tabs, now);
        if (!tabs.containsKey(session) && (tabs.size() >= MAX_TABS_PER_ITEM || openTabs.get() >= MAX_TABS_TOTAL)) {
            return tabs.size();
        }
        boolean newVisit = tabs.put(session, now) == null;
        if (newVisit) {
            openTabs.incrementAndGet();
        }
        if (newVisit && !seller.equals(username)) {
            jdbc.update("UPDATE items SET view_count = view_count + 1 WHERE id = ?", itemId);
        }
        if (username != null && !seller.equals(username)) {
            interestService.recordView(username, itemId, newVisit);
        }
        return tabs.size();
    }

    private String sellerOf(Integer itemId) {
        String seller = sellers.get(itemId);
        if (seller == null) {
            seller = jdbc.query("SELECT u.username FROM items i JOIN users u ON u.id = i.seller_id WHERE i.id = ?",
                    (rs, i) -> rs.getString(1), itemId).stream().findFirst()
                    .orElseThrow(() -> new IllegalArgumentException("Obiectul nu a fost gasit!"));
            if (sellers.size() >= MAX_CACHED) {
                sellers.clear();
            }
            sellers.put(itemId, seller);
        }
        return seller;
    }

    // How many people watch the item ("N urmaresc" on the item page), counted again at most once a minute
    public long watchers(Integer itemId) {
        long now = System.currentTimeMillis();
        long[] cached = watcherCounts.get(itemId);
        if (cached != null && now - cached[1] < WATCHERS_TTL_MS) {
            return cached[0];
        }
        long count = watchedItemRepository.countByItemId(itemId);
        if (watcherCounts.size() >= MAX_CACHED) {
            watcherCounts.clear();
        }
        watcherCounts.put(itemId, new long[]{count, now});
        return count;
    }

    // A deleted listing: forget what was kept about it
    @org.springframework.context.event.EventListener
    public void onAuctionEvent(AuctionEvent event) {
        if ("deleted".equals(event.type()) && event.itemId() != null) {
            sellers.remove(event.itemId());
            watcherCounts.remove(event.itemId());
            Map<String, Long> tabs = viewers.remove(event.itemId());
            if (tabs != null) {
                openTabs.addAndGet(-tabs.size());
            }
        }
    }

    // Someone started or stopped watching: the count on the page follows at once
    public void watchersChanged(Integer itemId) {
        watcherCounts.remove(itemId);
    }

    public void leave(Integer itemId, String session) {
        Map<String, Long> tabs = viewers.get(itemId);
        if (tabs != null && session != null && tabs.remove(session) != null) {
            openTabs.decrementAndGet();
        }
    }

    private void dropClosedTabs(Map<String, Long> tabs, long now) {
        int before = tabs.size();
        if (tabs.values().removeIf(seen -> now - seen > PRESENCE_TTL_MS)) {
            openTabs.addAndGet(tabs.size() - before);
        }
    }

    // Tabs that stopped asking go even on listings nobody opens again, and the total is counted again
    @Scheduled(fixedRate = 30_000)
    public void forgetClosedTabs() {
        long now = clock.getAsLong();
        int total = 0;
        for (Map<String, Long> tabs : viewers.values()) {
            tabs.values().removeIf(seen -> now - seen > PRESENCE_TTL_MS);
            total += tabs.size();
        }
        openTabs.set(total);
    }

    int openTabs() {
        return openTabs.get();
    }

    public List<LiveComment> comments(Integer itemId) {
        List<LiveComment> newest = new ArrayList<>(liveCommentRepository.findTop50ByItemIdOrderByCreatedAtDesc(itemId));
        java.util.Collections.reverse(newest);
        return newest;
    }

    @Transactional
    public LiveComment comment(Integer itemId, String username, String text) {
        Item item = itemRepository.findById(itemId)
                .orElseThrow(() -> new IllegalArgumentException("Obiectul nu a fost gasit!"));
        if (!Boolean.TRUE.equals(item.getActive())) {
            throw new IllegalArgumentException("Chatul live este deschis doar cat timp dureaza licitatia.");
        }
        long now = System.currentTimeMillis();
        Long previous = lastComment.get(username);
        if (previous != null && now - previous < COMMENT_INTERVAL_MS) {
            throw new IllegalArgumentException("Mai asteapta putin intre mesaje.");
        }
        if (liveCommentRepository.countByAuthor_UsernameAndCreatedAtAfter(username, LocalDateTime.now().minusHours(1)) >= COMMENTS_PER_HOUR) {
            throw new IllegalArgumentException("Ai scris multe mesaje in ultima ora. Incearca din nou mai tarziu.");
        }
        User author = userRepository.findByUsername(username)
                .orElseThrow(() -> new IllegalArgumentException("Utilizatorul nu a fost gasit!"));
        LiveComment comment = new LiveComment();
        comment.setItem(item);
        comment.setAuthor(author);
        comment.setText(text.trim());
        liveCommentRepository.save(comment);
        lastComment.put(username, now);
        events.publishEvent(AuctionEvent.comment(itemId, username));
        return comment;
    }
}
