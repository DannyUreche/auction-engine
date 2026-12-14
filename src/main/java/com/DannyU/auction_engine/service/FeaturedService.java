package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.AppSetting;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.repository.AppSettingRepository;
import com.DannyU.auction_engine.repository.ItemRepository;
import jakarta.persistence.EntityManager;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

// "Licitatia saptamanii": one auction highlighted on the home page. An admin can choose it (stored in
// app_settings); otherwise the busiest running auction that ends within 7 days is picked automatically.
// The answer is kept for `app.featured.cache-seconds` (every home page asks for it, and asked again on every bid on it):
// a bid, closing or deletion of the shown auction and an admin's choice empty it, and the open tabs that ask right
// after the same live bid share one read.
@Service
public class FeaturedService {

    static final String SETTING = "featured_item_id";

    private final AppSettingRepository appSettingRepository;
    private final ItemRepository itemRepository;
    private final EntityManager entityManager;
    private final org.springframework.transaction.support.TransactionTemplate readOnly;
    private final long maxAgeMillis;

    private volatile Optional<Featured> cached;
    private volatile long cachedAt;
    private final java.util.concurrent.atomic.AtomicLong generation = new java.util.concurrent.atomic.AtomicLong();

    public FeaturedService(AppSettingRepository appSettingRepository, ItemRepository itemRepository, EntityManager entityManager,
                           org.springframework.transaction.PlatformTransactionManager transactionManager,
                           @org.springframework.beans.factory.annotation.Value("${app.featured.cache-seconds:60}") long cacheSeconds) {
        this.appSettingRepository = appSettingRepository;
        this.itemRepository = itemRepository;
        this.entityManager = entityManager;
        this.readOnly = new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        this.readOnly.setReadOnly(true);
        this.maxAgeMillis = Math.max(0, cacheSeconds) * 1000;
    }

    public record Bidder(String username, BigDecimal amount, long bids) {
    }

    public record Featured(Item item, boolean chosenByAdmin, long bids, long watchers, List<Bidder> leaderboard) {
    }

    // Not @Transactional: an answer from memory must not take a database connection (that wakes the database up)
    public Optional<Featured> current() {
        Optional<Featured> fresh = fresh();
        if (fresh != null) {
            return fresh;
        }
        synchronized (this) {
            fresh = fresh();
            if (fresh != null) {
                return fresh;
            }
            long before = generation.get();
            Optional<Featured> loaded = readOnly.execute(status -> load());
            if (maxAgeMillis > 0 && generation.get() == before) {
                cached = loaded;
                cachedAt = System.currentTimeMillis();
            }
            return loaded;
        }
    }

    private Optional<Featured> fresh() {
        Optional<Featured> value = cached;
        return value != null && System.currentTimeMillis() - cachedAt < maxAgeMillis ? value : null;
    }

    public void forget() {
        generation.incrementAndGet();
        cached = null;
    }

    // Now and once the admin's choice is committed (a home page could read the old one in between)
    private void forgetAfterCommit() {
        forget();
        if (org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
            org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                    new org.springframework.transaction.support.TransactionSynchronization() {
                        @Override
                        public void afterCompletion(int status) {
                            forget();
                        }
                    });
        }
    }

    // A bid on the shown auction (new price, bids, leaderboard), its closing or deletion: read it again. Before the live
    // event goes out to the browsers, which ask for it as soon as they get one.
    @org.springframework.core.annotation.Order(org.springframework.core.Ordered.HIGHEST_PRECEDENCE)
    @org.springframework.transaction.event.TransactionalEventListener(fallbackExecution = true)
    public void onAuctionEvent(AuctionEvent event) {
        Optional<Featured> shown = cached;
        if (shown != null && event.itemId() != null && List.of("bid", "closed", "deleted").contains(event.type())
                && shown.map(featured -> event.itemId().equals(featured.item().getId())).orElse(true)) {
            forget();
        }
    }

    private Optional<Featured> load() {
        Optional<Item> chosen = appSettingRepository.findById(SETTING)
                .flatMap(setting -> itemRepository.findById(Integer.valueOf(setting.getValue())))
                .filter(item -> Boolean.TRUE.equals(item.getActive()));
        Optional<Item> item = chosen.isPresent() ? chosen : busiest();
        return item.map(found -> new Featured(found, chosen.isPresent(), count("SELECT COUNT(b) FROM Bid b WHERE b.item.id = :id", found),
                count("SELECT COUNT(w) FROM WatchedItem w WHERE w.item.id = :id", found), leaderboard(found)));
    }

    @Transactional
    public void choose(Integer itemId) {
        forgetAfterCommit();
        Item item = itemRepository.findById(itemId).orElseThrow(() -> new IllegalArgumentException("Obiectul nu a fost gasit!"));
        if (!Boolean.TRUE.equals(item.getActive())) {
            throw new IllegalArgumentException("Doar o licitatie activa poate fi licitatia saptamanii!");
        }
        AppSetting setting = appSettingRepository.findById(SETTING).orElseGet(AppSetting::new);
        setting.setKey(SETTING);
        setting.setValue(String.valueOf(itemId));
        appSettingRepository.save(setting);
    }

    @Transactional
    public void clear() {
        forgetAfterCommit();
        appSettingRepository.deleteById(SETTING);
    }

    // Started, ends within a week; most watchers and bids first
    private Optional<Item> busiest() {
        LocalDateTime now = LocalDateTime.now();
        List<Item> items = entityManager.createQuery("""
                        SELECT i FROM Item i WHERE i.active = true AND i.endTime > :now AND i.endTime < :week
                        AND (i.startTime IS NULL OR i.startTime <= :now)
                        ORDER BY ((SELECT COUNT(w) FROM WatchedItem w WHERE w.item = i) * 2
                                  + (SELECT COUNT(b) FROM Bid b WHERE b.item = i)) DESC, i.currentPrice DESC""", Item.class)
                .setParameter("now", now)
                .setParameter("week", now.plusDays(7))
                .setMaxResults(1)
                .getResultList();
        return items.stream().findFirst();
    }

    // The 5 bidders with the highest offers (one row per bidder)
    private List<Bidder> leaderboard(Item item) {
        List<Object[]> rows = entityManager.createQuery("""
                        SELECT b.bidder.username, MAX(b.amount), COUNT(b) FROM Bid b WHERE b.item.id = :id
                        GROUP BY b.bidder.username ORDER BY MAX(b.amount) DESC""", Object[].class)
                .setParameter("id", item.getId())
                .setMaxResults(5)
                .getResultList();
        return rows.stream().map(row -> new Bidder((String) row[0], (BigDecimal) row[1], (Long) row[2])).toList();
    }

    private long count(String jpql, Item item) {
        return entityManager.createQuery(jpql, Long.class).setParameter("id", item.getId()).getSingleResult();
    }
}
