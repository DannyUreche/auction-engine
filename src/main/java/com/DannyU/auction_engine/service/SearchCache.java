package com.DannyU.auction_engine.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;

// The answers of GET /api/items/search, kept for a short while. The home page asks every visitor's browser for the
// same lists (the first 50 listings, the 10 of the carousel) and asks again every minute while it is watched, so
// most of those queries returned the previous answer once more, read out of the free database again each time.
//
// Any change to a listing empties it: an insert, update or delete of an item row (ItemChangeListener: bids, new and
// edited listings, starts, closings, campaign prices), photo changes and demo data (called by hand). It is emptied at
// once and again after the transaction commits, and an answer is only kept when nothing changed while it was read,
// so the cache never shows an older price or state than the database. Only what depends on the clock can be up to
// `app.search.cache-seconds` old: a Dutch price drop (one UPDATE in AuctionScheduler, which on purpose doesn't empty
// it - with many Dutch listings that would be every minute; cards work the Dutch price out themselves and browsers
// get the drops as live `update` events) and the "ending within 24 h" filter.
@Component
public class SearchCache {

    // Bumped by every change; an answer read while it moved is not kept
    private static final AtomicLong GENERATION = new AtomicLong();
    // Every cache of this JVM (the entity listener is created by Hibernate, not by Spring; the tests run several
    // application contexts side by side)
    private static final java.util.Set<SearchCache> INSTANCES =
            java.util.Collections.synchronizedSet(java.util.Collections.newSetFromMap(new java.util.WeakHashMap<>()));

    private final long ttlMillis;
    private final Map<String, Cached> entries;
    // Economy mode (DbEconomy): answers live this long instead (every listing change still empties them)
    static final long STRETCHED_MILLIS = 10 * 60_000;
    private volatile boolean stretched;
    // The last answer read for each key, kept when a change empties `entries` (and also when something changed while
    // it was read). Served only when the economy mode refuses a new read (DbEconomy.Busy) and it is at most
    // STRETCHED_MILLIS old: someone bidding all the time empties the cache with every bid, and the home page would
    // otherwise get errors instead of a list a few minutes old (its prices are patched by the live events anyway).
    private final Map<String, Cached> lastKnown;

    private record Cached(ItemSearchService.Page page, long at) {
    }

    public SearchCache(@Value("${app.search.cache-seconds:120}") long seconds,
                       @Value("${app.search.cache-entries:40}") int maxEntries) {
        this.ttlMillis = Math.max(0, seconds) * 1000;
        // access order + a size cap: a bot asking for random words only pushes out the oldest answers
        this.entries = java.util.Collections.synchronizedMap(new LinkedHashMap<>(16, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Cached> eldest) {
                return size() > Math.max(1, maxEntries);
            }
        });
        this.lastKnown = java.util.Collections.synchronizedMap(new LinkedHashMap<>(16, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Cached> eldest) {
                return size() > Math.max(1, maxEntries);
            }
        });
        INSTANCES.add(this);
    }

    // The answer for these query parameters, from the cache or from `load`
    public ItemSearchService.Page get(Map<String, String> params, Supplier<ItemSearchService.Page> load) {
        if (ttlMillis == 0) {
            return load.get();
        }
        String key = key(params);
        long now = System.currentTimeMillis();
        Cached hit = entries.get(key);
        if (hit != null && now - hit.at() < ttl()) {
            return hit.page();
        }
        long before = GENERATION.get();
        ItemSearchService.Page page;
        try {
            page = load.get();
        } catch (DbEconomy.Busy busy) {
            Cached old = lastKnown.get(key);
            if (old != null && now - old.at() < STRETCHED_MILLIS) {
                return old.page();
            }
            throw busy;
        }
        Cached read = new Cached(page, now);
        lastKnown.put(key, read);
        // a listing changed while the database was read: the answer may already be old
        if (GENERATION.get() == before) {
            entries.put(key, read);
        }
        return page;
    }

    private final Map<String, CachedValue> values = new java.util.concurrent.ConcurrentHashMap<>();

    private record CachedValue(Object value, long at) {
    }

    // Another answer about the active listings (the county counts of the home page map), kept and emptied exactly like
    // the search answers. `load` should be the @Transactional call itself, so a hit takes no database connection
    @SuppressWarnings("unchecked")
    public <T> T value(String key, Supplier<T> load) {
        if (ttlMillis == 0) {
            return load.get();
        }
        long now = System.currentTimeMillis();
        CachedValue hit = values.get(key);
        if (hit != null && now - hit.at() < ttl()) {
            return (T) hit.value();
        }
        long before = GENERATION.get();
        T value = load.get();
        if (GENERATION.get() == before) {
            values.put(key, new CachedValue(value, now));
        }
        return value;
    }

    // The same parameters in any order give the same key; empty ones are left out (?cat=&q= is the plain list)
    static String key(Map<String, String> params) {
        TreeMap<String, String> sorted = new TreeMap<>();
        params.forEach((name, value) -> {
            if (value != null && !value.isBlank()) {
                sorted.put(name, value.trim());
            }
        });
        return sorted.toString();
    }

    public int size() {
        return entries.size();
    }

    // Called by DbEconomy when the economy mode starts or ends
    public void stretch(boolean on) {
        stretched = on;
    }

    private long ttl() {
        return stretched ? Math.max(ttlMillis, STRETCHED_MILLIS) : ttlMillis;
    }

    // A listing changed: empty the cache now and once more when the transaction ends (another request could read the
    // database before the commit and keep that older answer)
    public static void listingsChanged() {
        forgetAll();
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                // before the live events go out (AuctionEventService): browsers ask for the lists as soon as they get one
                @Override
                public int getOrder() {
                    return org.springframework.core.Ordered.HIGHEST_PRECEDENCE;
                }

                @Override
                public void afterCompletion(int status) {
                    forgetAll();
                }
            });
        }
    }

    private static void forgetAll() {
        GENERATION.incrementAndGet();
        synchronized (INSTANCES) {
            INSTANCES.forEach(cache -> {
                cache.entries.clear();
                cache.values.clear();
            });
        }
    }
}
