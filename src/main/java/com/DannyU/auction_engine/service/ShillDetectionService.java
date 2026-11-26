package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.AuditEntry;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

// Shill bidding: a seller pushing up their own prices through other accounts. No IP addresses are stored, so the
// detection looks at behaviour, per pair (bidder -> seller) with at least MIN_BIDS bids:
//   never wins     bid on 2+ of the seller's closed auctions, won none     (+30)  the core of shill bidding
//   concentration  most of the bidder's bids go to this seller            (+15 / +25)
//   one seller     the bidder never bid on anyone else                     (+10)
//   new account    created less than NEW_ACCOUNT_DAYS before bidding here  (+10)
//   reactive       half of the bids came within 2 minutes after a rival    (+15)
//   real buyer     won at least one of the seller's auctions               (-30)
// A score of 50+ is shown to the admins as suspect, 70+ as high risk. It is a hint for a human, never an automatic block.
@Service
@RequiredArgsConstructor
public class ShillDetectionService {

    static final int MIN_BIDS = 3;
    static final int SUSPECT = 50;
    static final int HIGH = 70;
    static final int NEW_ACCOUNT_DAYS = 14;

    private final EntityManager entityManager;
    private final AuditService auditService;

    public record Signal(String code, String text, int points) {
    }

    public record Suspect(Integer bidderId, String bidder, boolean bidderBlocked, Integer sellerId, String seller, int score,
                          String level, long bids, long items, long wins, List<Signal> signals) {
    }

    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public List<Suspect> suspects() {
        List<Object[]> rows = entityManager.createNativeQuery("""
                        WITH pair AS (
                            SELECT b.bidder_id, i.seller_id,
                                   COUNT(*)                                        AS bids,
                                   COUNT(DISTINCT b.item_id)                       AS items,
                                   COUNT(DISTINCT b.item_id) FILTER (WHERE i.active = FALSE)                     AS closed_items,
                                   COUNT(DISTINCT b.item_id) FILTER (WHERE i.winner_id = b.bidder_id)            AS wins,
                                   MIN(b.created_at)                               AS first_bid,
                                   COUNT(*) FILTER (WHERE EXISTS (
                                       SELECT 1 FROM bids r WHERE r.item_id = b.item_id AND r.bidder_id <> b.bidder_id
                                         AND r.created_at < b.created_at AND r.created_at >= b.created_at - INTERVAL '2 minutes')) AS reactive
                            FROM bids b JOIN items i ON i.id = b.item_id
                            WHERE b.automatic = FALSE AND b.bidder_id <> i.seller_id
                            GROUP BY b.bidder_id, i.seller_id
                            HAVING COUNT(*) >= :minBids
                        ), totals AS (
                            SELECT b.bidder_id, COUNT(*) AS all_bids, COUNT(DISTINCT i.seller_id) AS sellers
                            FROM bids b JOIN items i ON i.id = b.item_id
                            WHERE b.automatic = FALSE
                            GROUP BY b.bidder_id
                        )
                        SELECT p.bidder_id, ub.username, ub.blocked, p.seller_id, us.username, p.bids, p.items, p.closed_items, p.wins,
                               t.all_bids, t.sellers, ub.created_at, p.first_bid, p.reactive
                        FROM pair p
                        JOIN totals t ON t.bidder_id = p.bidder_id
                        JOIN users ub ON ub.id = p.bidder_id
                        JOIN users us ON us.id = p.seller_id
                        WHERE NOT EXISTS (SELECT 1 FROM shill_reviews r WHERE r.bidder_id = p.bidder_id AND r.seller_id = p.seller_id)""")
                .setParameter("minBids", MIN_BIDS)
                .getResultList();

        List<Suspect> suspects = new ArrayList<>();
        for (Object[] row : rows) {
            long bids = number(row[5]);
            long items = number(row[6]);
            long closed = number(row[7]);
            long wins = number(row[8]);
            long allBids = number(row[9]);
            long sellers = number(row[10]);
            LocalDateTime created = toTime(row[11]);
            LocalDateTime firstBid = toTime(row[12]);
            long reactive = number(row[13]);

            List<Signal> signals = new ArrayList<>();
            double share = (double) bids / Math.max(1, allBids);
            if (share >= 0.8) {
                signals.add(new Signal("CONCENTRATION", Math.round(share * 100) + "% din ofertele lui sunt la acest vanzator", 25));
            } else if (share >= 0.6) {
                signals.add(new Signal("CONCENTRATION", Math.round(share * 100) + "% din ofertele lui sunt la acest vanzator", 15));
            }
            if (closed >= 2 && wins == 0) {
                signals.add(new Signal("NEVER_WINS", "a licitat la " + closed + " licitatii incheiate ale vanzatorului si n-a castigat niciuna", 30));
            }
            if (sellers == 1) {
                signals.add(new Signal("ONE_SELLER", "nu a licitat niciodata la alt vanzator", 10));
            }
            if (created != null && firstBid != null && Duration.between(created, firstBid).toDays() < NEW_ACCOUNT_DAYS) {
                signals.add(new Signal("NEW_ACCOUNT", "contul avea " + Duration.between(created, firstBid).toDays()
                        + " zile cand a inceput sa liciteze aici", 10));
            }
            if (reactive * 2 >= bids) {
                signals.add(new Signal("REACTIVE", reactive + " din " + bids + " oferte au venit la mai putin de 2 minute dupa un rival", 15));
            }
            if (wins > 0) {
                signals.add(new Signal("REAL_BUYER", "a castigat " + wins + (wins == 1 ? " licitatie" : " licitatii") + " ale vanzatorului (cumparator real)", -30));
            }
            int score = Math.max(0, Math.min(100, signals.stream().mapToInt(Signal::points).sum()));
            if (score >= SUSPECT) {
                suspects.add(new Suspect(number32(row[0]), String.valueOf(row[1]), Boolean.TRUE.equals(row[2]), number32(row[3]),
                        String.valueOf(row[4]), score, score >= HIGH ? "HIGH" : "SUSPECT", bids, items, wins, signals));
            }
        }
        suspects.sort(Comparator.comparingInt(Suspect::score).reversed().thenComparing(Suspect::bids, Comparator.reverseOrder()));
        return suspects;
    }

    // The admin looked at the pair and it is fine: it won't be flagged again
    @Transactional
    public void dismiss(Integer bidderId, Integer sellerId, String admin) {
        if (bidderId == null || sellerId == null) {
            throw new IllegalArgumentException("Alege perechea licitator - vanzator.");
        }
        entityManager.createNativeQuery("""
                        INSERT INTO shill_reviews (bidder_id, seller_id, admin) VALUES (:bidder, :seller, :admin)
                        ON CONFLICT (bidder_id, seller_id) DO NOTHING""")
                .setParameter("bidder", bidderId).setParameter("seller", sellerId).setParameter("admin", admin)
                .executeUpdate();
        auditService.record(admin, AuditEntry.Action.DISMISS_SHILL, "USER", bidderId, "licitator #" + bidderId,
                "verificat fata de vanzatorul #" + sellerId);
    }

    private static long number(Object value) {
        return value == null ? 0 : ((Number) value).longValue();
    }

    private static Integer number32(Object value) {
        return ((Number) value).intValue();
    }

    private static LocalDateTime toTime(Object value) {
        if (value instanceof LocalDateTime time) {
            return time;
        }
        if (value instanceof java.sql.Timestamp timestamp) {
            return timestamp.toLocalDateTime();
        }
        return null;
    }
}
