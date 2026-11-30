package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Category;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.text.Normalizer;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

// What a user is interested in, from what they did: items they looked at (visits + time on the page), watched, bid on
// and bought. Each signal has a weight, halved every 7 days, and adds to the item's category, to the words of its name
// (so a "hanorac sport" in Moda and a "geaca de alergare" in Sport meet on "sport") and to a price level.
@Service
@RequiredArgsConstructor
public class InterestService {

    static final double HALF_LIFE_DAYS = 7;
    static final double VIEW = 1;          // + up to 5 for the time spent (1 per minute) + 0.5 per repeat visit
    static final double WATCH = 4;
    static final double BID = 6;
    static final double BOUGHT = 8;
    static final int MAX_SECONDS = 3600;

    private static final Set<String> STOP_WORDS = Set.of("din", "cu", "de", "pentru", "si", "la", "cel", "cea", "foarte", "nou", "noua",
            "noi", "stare", "buna", "bun", "original", "originala", "marime", "model", "set", "editie", "the", "and", "with", "for", "mare",
            "mic", "mica", "fara", "sau", "pe", "in", "una", "unu", "doua", "trei", "inch", "cutie", "folosit", "folosita", "putin",
            // colours say little about taste and would dominate the generated names
            "negru", "neagra", "alb", "alba", "rosu", "rosie", "albastru", "albastra", "gri", "verde", "bleumarin", "galben", "maro", "roz");

    private final EntityManager entityManager;

    public enum Source { VIEW, WATCH, BID, BOUGHT }

    // An item the user did something with, and how much it counts now
    public record Signal(Integer itemId, String name, Category category, double price, Source source, double weight, Set<String> tokens) {
    }

    // total = all weights; actions = the part from watching, bidding and buying (clear intent, unlike a look)
    public record Profile(Map<Category, Double> categories, Map<String, Double> tokens, Map<String, String> words, Double logPrice,
                          double total, double actions, Set<Integer> viewed, Set<Integer> engaged, List<Signal> signals) {

        boolean isEmpty() {
            return total < 0.5;
        }
    }

    // ---------- Recording ----------

    // Called by every presence heartbeat of a logged-in visitor (not the seller): a new tab = a visit, the following
    // heartbeats credit the time since the previous one (at most 30 s each, so the 15 s heartbeats count fully)
    @Transactional
    public void recordView(String username, Integer itemId, boolean newVisit) {
        LocalDateTime now = LocalDateTime.now();
        entityManager.createNativeQuery("""
                        INSERT INTO item_views (user_id, item_id, visits, seconds, first_seen, last_seen)
                        SELECT u.id, :item, 1, 0, :now, :now FROM users u WHERE u.username = :username
                        ON CONFLICT (user_id, item_id) DO UPDATE SET
                            visits = item_views.visits + CASE WHEN :visit THEN 1 ELSE 0 END,
                            seconds = LEAST(:max, item_views.seconds + CASE WHEN :visit THEN 0
                                ELSE LEAST(30, GREATEST(0, CAST(EXTRACT(EPOCH FROM (CAST(:now AS TIMESTAMP) - item_views.last_seen)) AS INT))) END),
                            last_seen = :now""")
                .setParameter("item", itemId).setParameter("now", now).setParameter("username", username)
                .setParameter("visit", newVisit).setParameter("max", MAX_SECONDS)
                .executeUpdate();
    }

    @Transactional
    public int clear(String username) {
        return entityManager.createNativeQuery("DELETE FROM item_views WHERE user_id = (SELECT id FROM users WHERE username = :u)")
                .setParameter("u", username).executeUpdate();
    }

    // ---------- Profile ----------

    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public Profile profile(String username) {
        LocalDateTime now = LocalDateTime.now();
        List<Object[]> rows = entityManager.createNativeQuery("""
                        SELECT s.item_id, i.name, i.category, COALESCE(i.buy_now_price, i.current_price), s.source, s.at, s.base
                        FROM (
                            SELECT v.item_id, 'VIEW' AS source, v.last_seen AS at,
                                   1 + LEAST(v.seconds, 300) / 60.0 + LEAST(v.visits - 1, 4) * 0.5 AS base
                            FROM item_views v WHERE v.user_id = u.id
                            UNION ALL SELECT w.item_id, 'WATCH', w.created_at, :watch FROM watched_items w WHERE w.user_id = u.id
                            UNION ALL SELECT b.item_id, 'BID', MAX(b.created_at), :bid FROM bids b
                                      WHERE b.bidder_id = u.id AND b.automatic = FALSE GROUP BY b.item_id
                            UNION ALL SELECT o.item_id, 'BOUGHT', o.created_at, :bought FROM orders o WHERE o.buyer_id = u.id
                        ) s JOIN items i ON i.id = s.item_id""".replace("u.id", "(SELECT id FROM users WHERE username = :username)"))
                .setParameter("username", username).setParameter("watch", WATCH).setParameter("bid", BID).setParameter("bought", BOUGHT)
                .getResultList();

        Map<Category, Double> categories = new EnumMap<>(Category.class);
        Map<String, Double> tokens = new HashMap<>();
        Map<String, String> words = new HashMap<>();
        Set<Integer> viewed = new HashSet<>();
        Set<Integer> engaged = new HashSet<>();
        List<Signal> signals = new ArrayList<>();
        double total = 0;
        double actions = 0;
        double priceSum = 0;
        for (Object[] r : rows) {
            Integer itemId = ((Number) r[0]).intValue();
            Source source = Source.valueOf((String) r[4]);
            LocalDateTime at = r[5] instanceof java.sql.Timestamp ts ? ts.toLocalDateTime() : (LocalDateTime) r[5];
            double ageDays = Math.max(0, ChronoUnit.MINUTES.between(at, now) / 1440.0);
            double weight = ((Number) r[6]).doubleValue() * Math.pow(0.5, ageDays / HALF_LIFE_DAYS);
            Category category = Category.valueOf((String) r[2]);
            double price = r[3] == null ? 0 : ((Number) r[3]).doubleValue();
            Map<String, String> itemWords = words((String) r[1]);
            Set<String> itemTokens = itemWords.keySet();

            categories.merge(category, weight, Double::sum);
            for (String token : itemTokens) {
                tokens.merge(token, weight / Math.sqrt(itemTokens.size()), Double::sum);
            }
            itemWords.forEach(words::putIfAbsent);
            if (price > 0) {
                priceSum += weight * Math.log10(price);
            }
            total += weight;
            if (source == Source.VIEW) {
                viewed.add(itemId);
            } else {
                engaged.add(itemId);
                actions += weight;
            }
            signals.add(new Signal(itemId, (String) r[1], category, price, source, weight, itemTokens));
        }
        signals.sort(Comparator.comparingDouble(Signal::weight).reversed());
        return new Profile(categories, tokens, words, total > 0 && priceSum > 0 ? priceSum / total : null, total, actions, viewed, engaged,
                signals.size() > 40 ? signals.subList(0, 40) : signals);
    }

    // ---------- Words ----------

    // The meaningful words of a name, stemmed to 5 letters ("sportive" -> "sport", "alergare" -> "alerg"), each with the
    // word it came from (for display)
    static Map<String, String> words(String name) {
        Map<String, String> result = new java.util.LinkedHashMap<>();
        if (name == null) {
            return result;
        }
        String plain = Normalizer.normalize(name.toLowerCase(), Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        for (String word : plain.split("[^a-z0-9]+")) {
            if (word.length() < 3 || STOP_WORDS.contains(word) || word.chars().allMatch(Character::isDigit)) {
                continue;
            }
            result.putIfAbsent(word.length() > 5 ? word.substring(0, 5) : word, word);
        }
        return result;
    }

    static Set<String> tokens(String name) {
        return new LinkedHashSet<>(words(name).keySet());
    }
}
