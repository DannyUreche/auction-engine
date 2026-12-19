package com.DannyU.auction_engine.repository;

import com.DannyU.auction_engine.entity.Item;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

@Repository
public interface ItemRepository extends JpaRepository<Item, Integer> {

    // Gaseste toate obiectele care inca sunt active, DAR timpul lor a expirat
    List<Item> findByActiveTrueAndEndTimeBefore(LocalDateTime time);

    // Licitatiile deschise, cele care se termina mai repede primele
    List<Item> findByActiveTrueOrderByEndTimeAsc();

    // Demo data: only the listings of the given sellers (never the whole catalog in memory)
    List<Item> findBySeller_IdInAndActiveTrueOrderByEndTimeAsc(java.util.Collection<Integer> sellerIds);

    org.springframework.data.domain.Page<Item> findByActiveTrue(org.springframework.data.domain.Pageable pageable);

    // Obiectele puse la licitatie de un utilizator, cele mai noi primele
    List<Item> findBySellerUsernameOrderByIdDesc(String username);

    // The public profile: the newest active and sold listings, with the totals counted apart
    List<Item> findBySeller_UsernameAndActiveTrueOrderByIdDesc(String username, org.springframework.data.domain.Pageable page);

    List<Item> findBySeller_UsernameAndActiveFalseAndWinnerIsNotNullOrderByIdDesc(String username, org.springframework.data.domain.Pageable page);

    long countBySeller_UsernameAndActiveTrue(String username);

    long countBySeller_UsernameAndActiveFalseAndWinnerIsNotNull(String username);

    @Query("SELECT COALESCE(SUM(i.currentPrice), 0) FROM Item i WHERE i.seller.username = :username AND i.active = false AND i.winner IS NOT NULL")
    BigDecimal soldValueOf(@Param("username") String username);

    // A few of a seller's running listings, newest first ("Articolele vanzatorului" on the item page)
    List<Item> findBySellerUsernameAndActiveTrueOrderByIdDesc(String username, org.springframework.data.domain.Pageable pageable);

    // Obiectele castigate de un utilizator, cele mai recente primele
    List<Item> findByWinnerUsernameOrderByEndTimeDesc(String username);

    // ---------- Pentru pagina de administrare ----------

    long countByActiveTrue();

    long countByWinnerIsNotNull();

    long countBySellerId(Integer sellerId);

    // Vanzari (obiecte cu castigator) pe categorii: [categorie, numar, valoare]
    @Query("SELECT i.category, COUNT(i), SUM(i.currentPrice) FROM Item i WHERE i.winner IS NOT NULL GROUP BY i.category ORDER BY SUM(i.currentPrice) DESC")
    List<Object[]> salesByCategory();

    // Vanzatorii cu cea mai mare valoare vanduta: [username, numar, valoare]
    @Query("SELECT i.seller.username, COUNT(i), SUM(i.currentPrice) FROM Item i WHERE i.winner IS NOT NULL GROUP BY i.seller.username ORDER BY SUM(i.currentPrice) DESC")
    List<Object[]> topSellers();

    // Money reserved by a user: the current price of every running classic auction they are leading
    @Query("SELECT COALESCE(SUM(i.currentPrice), 0) FROM Item i WHERE i.active = true"
            + " AND i.auctionType = com.DannyU.auction_engine.entity.AuctionType.ENGLISH"
            + " AND EXISTS (SELECT b FROM Bid b WHERE b.item = i AND b.bidder.username = :username AND b.amount = i.currentPrice)")
    BigDecimal reservedBy(@Param("username") String username);

    // Scheduled auctions whose start time has come but whose watchers were not told yet
    List<Item> findByActiveTrueAndStartNotifiedFalseAndStartTimeBefore(LocalDateTime time);

    // Valoarea totala a obiectelor vandute (pretul final al celor cu castigator)
    @Query("SELECT COALESCE(SUM(i.currentPrice), 0) FROM Item i WHERE i.winner IS NOT NULL")
    BigDecimal sumSoldValue();

    // Listings the AI moderation hasn't looked at yet (oldest first)
    List<Item> findTop5ByAiCheckedFalseAndActiveTrueOrderByIdAsc();

    long countByAiCheckedFalseAndActiveTrue();

    // Reads the item and locks its row until the transaction ends (SELECT ... FOR UPDATE): two bids on the same
    // item are handled one after the other, so the second one sees the price set by the first
    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT i FROM Item i WHERE i.id = :id")
    java.util.Optional<Item> findByIdForUpdate(@Param("id") Integer id);

    // Only the price, without loading (or locking) the item: the cheap first check of a bid
    @Query("SELECT i.currentPrice FROM Item i WHERE i.id = :id")
    java.util.Optional<java.math.BigDecimal> currentPrice(@Param("id") Integer id);

    // What an email shows about an item: name, current price, main photo (path) and the hash of its last bid. A plain
    // read, so the background email listeners need no transaction for it.
    interface MailView {
        String getName();

        BigDecimal getPrice();

        String getPhoto();

        String getHash();
    }

    @Query(value = "SELECT i.name AS name, i.current_price AS price, "
            + "(SELECT '/api/images/' || p.image_filename FROM item_photos p WHERE p.item_id = i.id ORDER BY p.position LIMIT 1) AS photo, "
            + "(SELECT b.hash FROM bids b WHERE b.item_id = i.id ORDER BY b.id DESC LIMIT 1) AS hash "
            + "FROM items i WHERE i.id = :id", nativeQuery = true)
    java.util.Optional<MailView> mailView(@Param("id") Integer id);

    List<Item> findByLiveShow_IdOrderByShowPositionAsc(Integer liveShowId);
}
