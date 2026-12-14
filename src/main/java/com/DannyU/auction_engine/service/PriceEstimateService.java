package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Category;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.Normalizer;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

// "Cat valoreaza?": what similar items sold for. Sold items of the same category, the ones whose names share
// words with this item first; if fewer than 3 share a word, the whole category is used. Needs at least 2 sales.
@Service
@RequiredArgsConstructor
public class PriceEstimateService {

    static final int MAX_SALES = 20;
    private static final Set<String> STOP_WORDS = Set.of("pentru", "foarte", "stare", "buna", "noua", "nou", "vechi", "set", "din", "cu");

    private final EntityManager entityManager;

    public record Sale(Integer id, String name, BigDecimal price, LocalDateTime soldAt, String imageUrl) {
    }

    // basis: SIMILAR (name match) or CATEGORY; low/high = 25th and 75th percentile
    public record Estimate(String basis, int sales, BigDecimal low, BigDecimal median, BigDecimal high,
                           BigDecimal min, BigDecimal max, List<Sale> recent) {
    }

    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public Optional<Estimate> estimate(Integer itemId) {
        List<Object[]> rows = entityManager.createNativeQuery("SELECT name, category FROM items WHERE id = :id")
                .setParameter("id", itemId).getResultList();
        if (rows.isEmpty()) {
            throw new IllegalArgumentException("Obiectul nu a fost gasit!");
        }
        return estimate((String) rows.getFirst()[0], Category.valueOf((String) rows.getFirst()[1]), itemId);
    }

    // A sold item, as the estimate needs it
    record Sold(Integer id, String name, BigDecimal price, LocalDateTime soldAt, String photo) {
    }

    // Also used before an item exists (seller advice in the sell form): excludeId may be null.
    // Reads only the columns it needs (not whole listings with their photos and characteristics).
    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public Optional<Estimate> estimate(String name, Category category, Integer excludeId) {
        List<Object[]> rows = entityManager.createNativeQuery("""
                        SELECT i.id, i.name, i.current_price, i.end_time,
                               (SELECT p.image_filename FROM item_photos p WHERE p.item_id = i.id AND p.position = 0)
                        FROM items i
                        WHERE i.category = :category AND NOT i.active AND i.winner_id IS NOT NULL AND i.id <> :id
                        ORDER BY i.end_time DESC LIMIT 200""")
                .setParameter("category", category.name())
                .setParameter("id", excludeId == null ? -1 : excludeId)
                .getResultList();
        List<Sold> sold = rows.stream()
                .map(r -> new Sold(((Number) r[0]).intValue(), (String) r[1], new BigDecimal(r[2].toString()),
                        r[3] instanceof java.sql.Timestamp ts ? ts.toLocalDateTime() : (LocalDateTime) r[3], (String) r[4]))
                .toList();

        Set<String> words = words(name);
        List<Sold> similar = sold.stream()
                .filter(other -> overlap(words, words(other.name())) > 0)
                .sorted(Comparator.comparingInt((Sold other) -> overlap(words, words(other.name()))).reversed())
                .limit(MAX_SALES)
                .toList();
        String basis = "SIMILAR";
        if (similar.size() < 3) {
            similar = sold.stream().limit(MAX_SALES).toList();
            basis = "CATEGORY";
        }
        if (similar.size() < 2) {
            return Optional.empty();
        }

        List<BigDecimal> prices = similar.stream().map(Sold::price).sorted().toList();
        List<Sale> recent = similar.stream()
                .sorted(Comparator.comparing(Sold::soldAt).reversed())
                .limit(5)
                .map(other -> new Sale(other.id(), other.name(), other.price(), other.soldAt(),
                        other.photo() == null ? null : "/api/images/" + other.photo()))
                .toList();
        return Optional.of(new Estimate(basis, prices.size(), percentile(prices, 0.25), percentile(prices, 0.5),
                percentile(prices, 0.75), prices.getFirst(), prices.getLast(), recent));
    }

    // Linear interpolation between the closest ranks
    public static BigDecimal percentile(List<BigDecimal> sorted, double p) {
        double position = p * (sorted.size() - 1);
        int lower = (int) Math.floor(position);
        int upper = (int) Math.ceil(position);
        BigDecimal low = sorted.get(lower);
        BigDecimal value = low.add(sorted.get(upper).subtract(low).multiply(BigDecimal.valueOf(position - lower)));
        return value.setScale(0, RoundingMode.HALF_UP);
    }

    // Lower-case words of at least 4 letters, without diacritics and common filler words
    public static Set<String> words(String name) {
        String plain = Normalizer.normalize(name == null ? "" : name, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
        return Arrays.stream(plain.split("[^a-z0-9]+"))
                .filter(word -> word.length() >= 4 && !STOP_WORDS.contains(word))
                .collect(Collectors.toSet());
    }

    private static int overlap(Set<String> a, Set<String> b) {
        return (int) a.stream().filter(b::contains).count();
    }
}
