package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Bid;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.Notification;
import com.DannyU.auction_engine.repository.BidRepository;
import com.DannyU.auction_engine.repository.ItemRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class AuctionScheduler {

    private final ItemRepository itemRepository;
    private final BidRepository bidRepository;
    private final ApplicationEventPublisher eventPublisher;
    private final NotificationService notificationService;
    private final OrderService orderService;
    private final com.DannyU.auction_engine.repository.WatchedItemRepository watchedItemRepository;
    private final AlertService alertService;
    private final jakarta.persistence.EntityManager entityManager;
    private final com.DannyU.auction_engine.repository.OfferRepository offerRepository;

    // Opens the scheduled auctions whose time has come and lowers the Dutch prices. BackgroundJobs calls the two parts
    // every 15 s, but only while the database is awake or an auction is due (QuietGate)
    @Transactional
    public void updateRunningAuctions() {
        openScheduledAuctions();
        lowerDutchPrices();
    }

    @Transactional
    public void lowerDutchPrices() {
        updateDutchPrices(LocalDateTime.now());
    }

    // The next moment an auction starts or ends (null = none): until then an idle site leaves the database alone
    @Transactional(readOnly = true)
    public LocalDateTime nextDue() {
        Object[] row = (Object[]) entityManager.createNativeQuery(
                        "SELECT MIN(end_time), MIN(start_time) FILTER (WHERE NOT start_notified) FROM items WHERE active")
                .getSingleResult();
        LocalDateTime end = asTime(row[0]);
        LocalDateTime start = asTime(row[1]);
        return end == null ? start : start == null ? end : (start.isBefore(end) ? start : end);
    }

    private static LocalDateTime asTime(Object value) {
        return value instanceof java.sql.Timestamp ts ? ts.toLocalDateTime() : (LocalDateTime) value;
    }

    @Transactional
    public void openScheduledAuctions() {
        LocalDateTime now = LocalDateTime.now();
        for (Item item : itemRepository.findByActiveTrueAndStartNotifiedFalseAndStartTimeBefore(now)) {
            // Re-read with a row lock: a bid placed since the query must not be overwritten by this save
            lockAndRefresh(item);
            if (!Boolean.TRUE.equals(item.getActive()) || item.isStartNotified() || item.getStartTime().isAfter(now)) {
                continue;
            }
            item.setStartNotified(true);
            itemRepository.save(item);
            String message = "Licitatia pentru \"" + item.getName() + "\" a inceput!";
            notificationService.notify(item.getSeller(), Notification.Type.STARTED, item, message);
            watchedItemRepository.findByItemId(item.getId())
                    .forEach(watch -> notificationService.notify(watch.getUser(), Notification.Type.STARTED, item, message));
            eventPublisher.publishEvent(AuctionEvent.update(item.getId(), item.getCurrentPrice()));
            alertService.auctionOpened(item);
        }
    }

    // Same formula as Item.dutchPriceAt, worked out by the database: start price minus one drop per full minute since
    // the start, never below the floor
    private static final String DUTCH_PRICE = """
            GREATEST(COALESCE(floor_price, 0), start_price - price_drop
                * GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (CAST(:now AS timestamp) - start_time)) / 60)))""";

    // Lowers the running Dutch prices in one UPDATE that only sends back the rows whose price changed. Loading every
    // Dutch listing (description, photos, characteristics, seller) every 15 s moved gigabytes a day out of the
    // database once the demo catalog had a few hundred of them, and used up the free database's monthly transfer.
    // The UPDATE locks each row it changes and re-checks the conditions after a buy-now that held the lock.
    @SuppressWarnings("unchecked")
    void updateDutchPrices(LocalDateTime now) {
        List<Object[]> changed = entityManager.createNativeQuery("UPDATE items SET current_price = " + DUTCH_PRICE + """
                         WHERE active AND auction_type = 'DUTCH' AND start_time <= :now AND end_time >= :now
                           AND price_drop IS NOT NULL AND current_price <> """ + DUTCH_PRICE + """
                         RETURNING id, current_price""")
                .setParameter("now", now)
                .getResultList();
        for (Object[] row : changed) {
            eventPublisher.publishEvent(AuctionEvent.update(((Number) row[0]).intValue(), (java.math.BigDecimal) row[1]));
        }
    }

    private void lockAndRefresh(Item item) {
        entityManager.refresh(item, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
    }

    // Called every 15 s by BackgroundJobs (when the database is awake or an auction is due), so live show slots close
    // almost on time
    @Transactional
    public void closeExpiredAuctions() {
        // 1. Cautam toate licitatiile care inca apar ca active, dar au trecut de endTime
        List<Item> expiredItems = itemRepository.findByActiveTrueAndEndTimeBefore(LocalDateTime.now());

        for (Item item : expiredItems) {
            closeAuction(item);
        }
    }

    // Inchide o licitatie si stabileste castigatorul. Folosita si de administrator ("Inchide acum").
    @Transactional
    public void closeAuction(Item toClose) {
        // Lock the row and re-read it: a bid that arrives while we close waits, and an auction is never closed twice
        Item item;
        if (entityManager.contains(toClose)) {
            entityManager.flush(); // keep changes made earlier in this transaction (e.g. the buy-now price)
            entityManager.refresh(toClose, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
            item = toClose;
        } else {
            item = itemRepository.findByIdForUpdate(toClose.getId()).orElseThrow();
        }
        if (!Boolean.TRUE.equals(item.getActive())) {
            return;
        }
        offerRepository.expireOpen(item.getId());
        // 2. Cautam oferta cea mai mare
        Optional<Bid> winningBid = bidRepository.findTopByItemIdOrderByAmountDesc(item.getId());

        // 3. Inchidem licitatia si salvam castigatorul (daca exista)
        item.setActive(false);
        winningBid.ifPresent(bid -> item.setWinner(bid.getBidder()));
        itemRepository.save(item);

        // 4. Anuntam browserele conectate (se trimite abia dupa salvarea tranzactiei)
        eventPublisher.publishEvent(AuctionEvent.closed(item.getId(), item.getCurrentPrice(),
                item.getWinner() == null ? null : item.getWinner().getUsername(), item.getName()));

        // 5. The winner pays into escrow (OrderService); notifications for both
        if (winningBid.isPresent()) {
            orderService.open(item);
            notificationService.notify(item.getWinner(), Notification.Type.WON, item,
                    "Ai castigat \"" + item.getName() + "\" cu " + item.getCurrentPrice() + " RON! Banii stau in siguranta pana confirmi primirea obiectului.");
            notificationService.notify(item.getSeller(), Notification.Type.SOLD, item,
                    "\"" + item.getName() + "\" s-a vandut cu " + item.getCurrentPrice() + " RON lui " + item.getWinner().getUsername()
                            + ". Expediaza-l in " + OrderService.SHIP_DAYS + " zile; primesti banii cand cumparatorul confirma primirea.");
        } else {
            notificationService.notify(item.getSeller(), Notification.Type.UNSOLD, item,
                    "Licitatia pentru \"" + item.getName() + "\" s-a incheiat fara oferte.");
        }
        notifyWatchers(item);

        if (winningBid.isPresent()) {
            Bid winner = winningBid.get();
            System.out.println("🎉 [LICITATIE INCHEIATA] '" + item.getName() +
                    "' a fost castigat de " + winner.getBidder().getUsername() +
                    " cu suma de " + winner.getAmount() + "!");
        } else {
            System.out.println("⏳ [LICITATIE INCHEIATA] '" + item.getName() +
                    "' a expirat fara nicio oferta.");
        }
    }

    // Everyone else who watched the auction hears how it ended (the winner and the seller got their own notification above)
    private void notifyWatchers(Item item) {
        String message = item.getWinner() == null
                ? "Licitatia pentru \"" + item.getName() + "\" pe care o urmaresti s-a incheiat fara oferte."
                : "Licitatia pentru \"" + item.getName() + "\" pe care o urmaresti s-a incheiat: vandut cu " + item.getCurrentPrice() + " RON.";
        watchedItemRepository.findByItemId(item.getId()).stream()
                .map(watch -> watch.getUser())
                .filter(user -> !user.getId().equals(item.getSeller().getId()))
                .filter(user -> item.getWinner() == null || !user.getId().equals(item.getWinner().getId()))
                .forEach(user -> notificationService.notify(user, Notification.Type.WATCH_ENDED, item, message));
    }
}
