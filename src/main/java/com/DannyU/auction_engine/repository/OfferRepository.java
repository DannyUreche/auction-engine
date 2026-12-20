package com.DannyU.auction_engine.repository;

import com.DannyU.auction_engine.entity.Offer;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface OfferRepository extends JpaRepository<Offer, Integer> {

    List<Offer> findByItem_IdOrderByCreatedAtDesc(Integer itemId);

    List<Offer> findByItem_IdAndBuyer_UsernameOrderByCreatedAtDesc(Integer itemId, String username);

    // "Ofertele mele": a buyer's offers on listings that are still running, newest first
    List<Offer> findTop50ByBuyer_UsernameAndItem_ActiveTrueOrderByCreatedAtDesc(String username);

    // Open offers stop counting once the item gets a bid, sells or closes
    @Modifying
    @Query("UPDATE Offer o SET o.status = com.DannyU.auction_engine.entity.Offer.Status.EXPIRED, o.respondedAt = CURRENT_TIMESTAMP"
            + " WHERE o.item.id = :itemId AND o.status IN (com.DannyU.auction_engine.entity.Offer.Status.PENDING,"
            + " com.DannyU.auction_engine.entity.Offer.Status.COUNTERED)")
    int expireOpen(@Param("itemId") Integer itemId);

    // A bid: the open offers of everyone else stop being valid, and so do the bidder's own ones that the bid
    // has reached (an offer must stay above the current price)
    @Modifying
    @Query("UPDATE Offer o SET o.status = com.DannyU.auction_engine.entity.Offer.Status.EXPIRED, o.respondedAt = CURRENT_TIMESTAMP"
            + " WHERE o.item.id = :itemId AND o.status IN (com.DannyU.auction_engine.entity.Offer.Status.PENDING,"
            + " com.DannyU.auction_engine.entity.Offer.Status.COUNTERED)"
            + " AND (o.buyer.id <> :bidderId OR COALESCE(o.counterAmount, o.amount) <= :amount)")
    int expireAfterBid(@Param("itemId") Integer itemId, @Param("bidderId") Integer bidderId, @Param("amount") java.math.BigDecimal amount);
}
