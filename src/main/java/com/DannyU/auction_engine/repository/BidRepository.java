package com.DannyU.auction_engine.repository;

import com.DannyU.auction_engine.entity.Bid;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface BidRepository extends JpaRepository<Bid, Integer> {

    List<Bid> findByItemIdOrderByAmountDesc(Integer itemId);

    // GET /api/bids/{itemId}: only the columns the listing's history shows (not the listing, not the bidders' accounts)
    @Query("""
            SELECT b.id, b.item.id, b.bidder.id, b.bidder.username, b.amount, b.automatic, b.createdAt, b.prevHash, b.hash
            FROM Bid b WHERE b.item.id = :itemId ORDER BY b.amount DESC, b.id DESC""")
    List<Object[]> historyRows(@Param("itemId") Integer itemId);

    // The bid chain of an item, oldest first (see BidChainService)
    List<Bid> findByItemIdOrderByIdAsc(Integer itemId);

    // Pentru AuctionScheduler (cauta oferta castigatoare)
    Optional<Bid> findTopByItemIdOrderByAmountDesc(Integer itemId);

    // Pentru ruta GET /api/bids/my (ofertele utilizatorului logat, cele mai noi primele)
    // "Ofertele mele": the newest 300 (each bid comes with its listing; an auto-bid war alone makes dozens)
    List<Bid> findTop300ByBidder_UsernameOrderByCreatedAtDescIdDesc(String username);

    // Pentru pagina de administrare

    // Numarul de oferte pe zi, incepand cu o data (graficul "Oferte pe zi")
    @Query(value = "SELECT CAST(created_at AS DATE) AS day, COUNT(*) AS bids FROM bids WHERE created_at >= :from GROUP BY day ORDER BY day",
            nativeQuery = true)
    List<Object[]> countPerDaySince(@Param("from") java.time.LocalDateTime from);

    long countByBidderId(Integer bidderId);

    long countByItemId(Integer itemId);

    // bids on the item by anyone other than this user (a private offer stays possible while only the buyer bid)
    long countByItemIdAndBidderIdNot(Integer itemId, Integer bidderId);

    // Sterge toate ofertele unui obiect (inainte de stergerea obiectului de catre admin).
    // clearAutomatically: ofertele sterse dispar si din memoria Hibernate, ca sa nu mai fie salvate la loc
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM Bid b WHERE b.item.id = :itemId")
    int deleteAllForItem(@Param("itemId") Integer itemId);
}