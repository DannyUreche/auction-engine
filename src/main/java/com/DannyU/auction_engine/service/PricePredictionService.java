package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.AuctionType;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.repository.ItemRepository;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Optional;
import java.util.Set;

// "Cat va ajunge?": a forecast of the final price of a running classic auction, without AI. For the sold items of
// the same category (similar names first, like PriceEstimateService) it looks at the price they had when as much
// time was left as this auction has now, and how much they still grew until the end. The median growth applied
// to the current price is the forecast; the 25th-75th percentiles give the range.
@Service
@RequiredArgsConstructor
public class PricePredictionService {

    static final int MIN_SAMPLES = 3;
    static final int MAX_SAMPLES = 60;

    private final ItemRepository itemRepository;
    private final EntityManager entityManager;

    // basis: SIMILAR (name match), CATEGORY or ALL (every sold classic auction); growth = median final/then ratio, as a percentage over the current price
    // buyNowLikely: the usual growth would pass the "Cumpara acum" price, so the forecast stops there
    public record Prediction(BigDecimal current, BigDecimal expected, BigDecimal low, BigDecimal high, int growthPercent,
                             int samples, String basis, long minutesLeft, boolean buyNowLikely) {
    }

    // hadBids: the sale already had bids when it had as much time left as this auction has now
    private record Sample(String name, BigDecimal then, BigDecimal end, boolean sameCategory, boolean hadBids) {
        double ratio() {
            return then.signum() == 0 ? 1 : end.doubleValue() / then.doubleValue();
        }
    }

    @Transactional(readOnly = true)
    public Optional<Prediction> predict(Integer itemId) {
        Item item = itemRepository.findById(itemId).orElseThrow(() -> new IllegalArgumentException("Obiectul nu a fost gasit!"));
        LocalDateTime now = LocalDateTime.now();
        if (!Boolean.TRUE.equals(item.getActive()) || item.getAuctionType() != AuctionType.ENGLISH || !item.isStarted()
                || !item.getEndTime().isAfter(now)) {
            return Optional.empty();
        }
        long secondsLeft = Duration.between(now, item.getEndTime()).getSeconds();
        // Compare like with like: an auction already bid up grows less than one still at its start price
        boolean hasBids = item.getCurrentPrice().compareTo(item.getStartPrice()) > 0;
        List<Sample> all = samples(item, secondsLeft);
        List<Sample> sameState = all.stream().filter(sample -> sample.hadBids() == hasBids).toList();
        List<Sample> sold = sameState.size() >= MIN_SAMPLES ? sameState : all;

        Set<String> words = PriceEstimateService.words(item.getName());
        List<Sample> similar = sold.stream().filter(Sample::sameCategory)
                .filter(s -> PriceEstimateService.words(s.name()).stream().anyMatch(words::contains)).toList();
        String basis = "SIMILAR";
        List<Sample> used = similar;
        if (similar.size() < MIN_SAMPLES) {
            used = sold.stream().filter(Sample::sameCategory).toList();
            basis = "CATEGORY";
        }
        // Few sales in the category: growth is relative, so all classic auctions are still a fair comparison
        if (used.size() < MIN_SAMPLES) {
            used = sold;
            basis = "ALL";
        }
        if (used.size() < MIN_SAMPLES) {
            return Optional.empty();
        }
        List<Double> ratios = used.stream().limit(MAX_SAMPLES).map(Sample::ratio).sorted(Comparator.naturalOrder()).toList();
        BigDecimal current = item.getCurrentPrice();
        BigDecimal cap = item.getBuyNowPrice(); // a buyer would take "Cumpara acum" before the price passes it
        BigDecimal expected = capped(scale(current, percentile(ratios, 0.5)), cap);
        BigDecimal low = capped(scale(current, percentile(ratios, 0.25)), cap);
        BigDecimal high = capped(scale(current, percentile(ratios, 0.75)), cap);
        int growth = (int) Math.round((percentile(ratios, 0.5) - 1) * 100);
        boolean buyNowLikely = cap != null && scale(current, percentile(ratios, 0.5)).compareTo(cap) >= 0;
        return Optional.of(new Prediction(current, expected, low, high, growth, ratios.size(), basis, secondsLeft / 60, buyNowLikely));
    }

    // Sold classic auctions of the category: their final price and the price they had with the same time left
    @SuppressWarnings("unchecked")
    private List<Sample> samples(Item item, long secondsLeft) {
        List<Object[]> rows = entityManager.createNativeQuery("""
                        SELECT i.name, i.current_price, i.category = :category, i.start_price,
                               COALESCE((SELECT MAX(b.amount) FROM bids b
                                         WHERE b.item_id = i.id AND b.created_at <= i.end_time - make_interval(secs => :left)),
                                        i.start_price)
                        FROM items i
                        WHERE i.active = FALSE AND i.winner_id IS NOT NULL AND i.auction_type = 'ENGLISH'
                          AND i.id <> :id
                        ORDER BY (i.category = :category) DESC, i.end_time DESC LIMIT 300""")
                .setParameter("left", (double) secondsLeft)
                .setParameter("category", item.getCategory().name())
                .setParameter("id", item.getId())
                .getResultList();
        List<Sample> samples = new ArrayList<>();
        for (Object[] row : rows) {
            BigDecimal then = new BigDecimal(row[4].toString());
            samples.add(new Sample(String.valueOf(row[0]), then, new BigDecimal(row[1].toString()), Boolean.TRUE.equals(row[2]),
                    then.compareTo(new BigDecimal(row[3].toString())) > 0));
        }
        return samples;
    }

    // Never below the current price: an auction can't end lower than it is now
    private static BigDecimal scale(BigDecimal current, double ratio) {
        return current.multiply(BigDecimal.valueOf(Math.max(1, ratio))).setScale(0, RoundingMode.HALF_UP);
    }

    private static BigDecimal capped(BigDecimal value, BigDecimal cap) {
        return cap == null ? value : value.min(cap.setScale(0, RoundingMode.HALF_UP));
    }

    static double percentile(List<Double> sorted, double p) {
        double position = p * (sorted.size() - 1);
        int lower = (int) Math.floor(position);
        int upper = (int) Math.ceil(position);
        return sorted.get(lower) + (sorted.get(upper) - sorted.get(lower)) * (position - lower);
    }
}
