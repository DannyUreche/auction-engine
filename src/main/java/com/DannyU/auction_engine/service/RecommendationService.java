package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.repository.ItemRepository;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

// The "Pentru tine" feed. Every running auction gets a score from the user's interest profile (InterestService):
//   38% category affinity + 37% similar words in the name + 12% price level close to what they look at
//   + 13% popularity (bids, watchers), mixed with plain popularity by the confidence in the profile (little history
//   = mostly popular, a lot = mostly personal, so the feed shifts gradually), + a little for auctions ending within a day;
// items seen in the last two days count less, own items and items already bid on / watched are left out.
// The list is then re-ranked: each repeat of a category costs 7% (so the favourite still dominates but isn't alone)
// and every 6th place goes to something popular from a category the user hasn't shown interest in (exploration).
// Each pick comes with the reason. Without any history the feed is simply the most popular auctions.
@Service
@RequiredArgsConstructor
public class RecommendationService {

    static final int MAX_FEED = 120;
    static final int EXPLORE_EVERY = 6;
    static final double CATEGORY_REPEAT = 0.93;
    // How sure we are about the profile: confidence = 1 - e^-(looks / VIEW_K + actions / ACTION_K). A visit with two
    // minutes on the page weighs 3, so 4 such visits give ~55% and 12 give ~90%; one bid (6) alone gives ~78%,
    // because bidding, watching and buying show clear intent
    static final double VIEW_K = 15;
    static final double ACTION_K = 4;

    private final ItemRepository itemRepository;
    private final InterestService interestService;
    private final EntityManager entityManager;
    private final SearchCache searchCache;

    public record FeedItem(Item item, double score, String reason, String kind) {
    }

    public record Interest(String label, double share) {
    }

    public record Feed(List<FeedItem> items, int page, int size, int total, List<Interest> categories, List<String> words,
                       boolean personalized) {
    }

    // The few columns the scoring needs. Loading every running listing as an entity (description, photos,
    // characteristics, seller) on every feed request moved megabytes out of the database per home page visit;
    // only the listings of the requested page are loaded whole.
    record Candidate(Integer id, String name, Category category, BigDecimal currentPrice, BigDecimal buyNowPrice,
                     LocalDateTime endTime, LocalDateTime startTime) {
        boolean started(LocalDateTime now) {
            return startTime == null || !now.isBefore(startTime);
        }
    }

    private record SellerCandidate(Candidate candidate, String seller) {
    }

    // The same rows for every user (each one only drops their own listings), kept with the search answers: every
    // listing change empties them
    private List<Candidate> candidates(String username) {
        List<SellerCandidate> all = searchCache.value("feed-candidates", this::loadCandidates);
        return all.stream().filter(row -> !row.seller().equals(username)).map(SellerCandidate::candidate).toList();
    }

    @SuppressWarnings("unchecked")
    private List<SellerCandidate> loadCandidates() {
        List<Object[]> rows = entityManager.createNativeQuery("""
                SELECT i.id, i.name, i.category, i.current_price, i.buy_now_price, i.end_time, i.start_time, u.username
                FROM items i JOIN users u ON u.id = i.seller_id
                WHERE i.active
                ORDER BY i.end_time, i.id""")
                .getResultList();
        return rows.stream().map(r -> new SellerCandidate(new Candidate(((Number) r[0]).intValue(), (String) r[1],
                Category.valueOf((String) r[2]), (BigDecimal) r[3], (BigDecimal) r[4], time(r[5]), time(r[6])), (String) r[7])).toList();
    }

    private static LocalDateTime time(Object value) {
        return value instanceof java.sql.Timestamp timestamp ? timestamp.toLocalDateTime() : (LocalDateTime) value;
    }

    // "Te-ar putea interesa" on the home page: the first items of the feed
    @Transactional(readOnly = true)
    public List<Item> recommendedFor(String username) {
        return feed(username, 0, 6).items().stream().map(FeedItem::item).toList();
    }

    @Transactional(readOnly = true)
    public Feed feed(String username, int page, int size) {
        InterestService.Profile profile = interestService.profile(username);
        List<Candidate> candidates = candidates(username).stream()
                .filter(item -> !profile.engaged().contains(item.id()))
                .toList();
        Map<Integer, Double> popularity = popularity();
        double maxPopularity = popularity.values().stream().mapToDouble(Double::doubleValue).max().orElse(1);
        LocalDateTime now = LocalDateTime.now();
        java.util.Set<Integer> recentlySeen = recentlySeen(username);

        double confidence = confidence(profile.total() - profile.actions(), profile.actions());
        double maxCategory = profile.categories().values().stream().mapToDouble(Double::doubleValue).max().orElse(1);
        double maxToken = profile.tokens().values().stream().mapToDouble(Double::doubleValue).max().orElse(1);
        List<Scored> scored = new ArrayList<>();
        for (Candidate item : candidates) {
            double pop = Math.log1p(popularity.getOrDefault(item.id(), 0.0)) / Math.log1p(Math.max(1, maxPopularity));
            double urgency = item.endTime().isBefore(now.plusDays(1)) && item.started(now) ? 0.03 : 0;
            if (profile.isEmpty()) {
                scored.add(new Scored(item, 0.8 * pop + urgency + 0.01, 0, 0, pop));
                continue;
            }
            double category = profile.categories().getOrDefault(item.category(), 0.0) / maxCategory;
            Set<String> tokens = InterestService.tokens(item.name());
            double tokenSum = tokens.stream().mapToDouble(t -> profile.tokens().getOrDefault(t, 0.0)).sum();
            double words = Math.min(1, tokenSum / (maxToken * 1.5));
            double price = profile.logPrice() == null ? 0.5 : priceFit(item, profile.logPrice());
            double personal = 0.38 * category + 0.37 * words + 0.12 * price + 0.13 * pop;
            double score = confidence * personal + (1 - confidence) * 0.8 * pop + urgency;
            if (recentlySeen.contains(item.id())) {
                score *= 0.35;
            }
            scored.add(new Scored(item, score, category, words, pop));
        }
        scored.sort(Comparator.comparingDouble(Scored::score).reversed());

        List<Ranked> ranked = rerank(scored, profile, maxCategory);
        int from = (int) Math.min((long) page * size, ranked.size());
        int to = Math.min(from + size, ranked.size());
        List<Ranked> shown = ranked.subList(from, to);
        Map<Integer, Item> items = new HashMap<>();
        itemRepository.findAllById(shown.stream().map(r -> r.item().id()).toList()).forEach(item -> items.put(item.getId(), item));
        List<FeedItem> feed = shown.stream().filter(r -> items.containsKey(r.item().id()))
                .map(r -> new FeedItem(items.get(r.item().id()), r.score(), r.reason(), r.kind())).toList();
        return new Feed(feed, page, size, ranked.size(), topCategories(profile), topWords(profile), !profile.isEmpty());
    }

    // 0 without history, towards 1 with a lot; actions (watch, bid, buy) count ~4x faster than looks
    static double confidence(double looks, double actions) {
        return 1 - Math.exp(-(looks / VIEW_K + actions / ACTION_K));
    }

    private record Scored(Candidate item, double score, double category, double words, double popularity) {
    }

    private record Ranked(Candidate item, double score, String reason, String kind) {
    }

    // Diversity: each repeat of a category costs a little; every EXPLORE_EVERY-th place is something new
    private List<Ranked> rerank(List<Scored> scored, InterestService.Profile profile, double maxCategory) {
        List<Scored> pool = new ArrayList<>(scored.size() > 400 ? scored.subList(0, 400) : scored);
        List<Scored> explore = scored.stream()
                .filter(s -> profile.categories().getOrDefault(s.item().category(), 0.0) / maxCategory < 0.15)
                .sorted(Comparator.comparingDouble(Scored::popularity).reversed())
                .collect(Collectors.toCollection(ArrayList::new));
        Map<Category, Integer> picked = new EnumMap<>(Category.class);
        List<Ranked> result = new ArrayList<>();
        java.util.Set<Integer> used = new java.util.HashSet<>();
        while (result.size() < MAX_FEED && !pool.isEmpty()) {
            boolean explorePlace = !profile.isEmpty() && result.size() % EXPLORE_EVERY == EXPLORE_EVERY - 1;
            if (explorePlace) {
                explore.removeIf(s -> used.contains(s.item().id()));
                if (!explore.isEmpty()) {
                    Scored s = explore.removeFirst();
                    used.add(s.item().id());
                    pool.removeIf(p -> p.item().id().equals(s.item().id()));
                    picked.merge(s.item().category(), 1, Integer::sum);
                    result.add(new Ranked(s.item(), round(s.score()), "Ceva nou de descoperit: popular in " + label(s.item().category()), "EXPLORE"));
                    continue;
                }
            }
            Scored best = null;
            double bestScore = -1;
            for (Scored s : pool) {
                double adjusted = s.score() * Math.pow(CATEGORY_REPEAT, picked.getOrDefault(s.item().category(), 0));
                if (adjusted > bestScore) {
                    bestScore = adjusted;
                    best = s;
                }
            }
            pool.remove(best);
            used.add(best.item().id());
            picked.merge(best.item().category(), 1, Integer::sum);
            result.add(new Ranked(best.item(), round(best.score()), reason(best, profile), kind(best, profile)));
        }
        return result;
    }

    private static String kind(Scored s, InterestService.Profile profile) {
        if (profile.isEmpty()) {
            return "POPULAR";
        }
        return s.words() >= 0.25 ? "SIMILAR" : s.category() >= 0.5 ? "CATEGORY" : "POPULAR";
    }

    // Why this item: the item from the history that shares the most words, else the category, else popularity
    private static String reason(Scored s, InterestService.Profile profile) {
        String kind = kind(s, profile);
        if (kind.equals("SIMILAR")) {
            Set<String> tokens = InterestService.tokens(s.item().name());
            return profile.signals().stream()
                    .filter(signal -> !signal.itemId().equals(s.item().id()))
                    .max(Comparator.comparingDouble(signal -> signal.weight() * signal.tokens().stream().filter(tokens::contains).count()))
                    .filter(signal -> signal.tokens().stream().anyMatch(tokens::contains))
                    .map(signal -> "Seamana cu „" + shorten(signal.name()) + "”, " + switch (signal.source()) {
                        case VIEW -> "la care te-ai uitat";
                        case WATCH -> "pe care il urmaresti";
                        case BID -> "la care ai licitat";
                        case BOUGHT -> "pe care l-ai cumparat";
                    })
                    .orElse("Din " + label(s.item().category()) + ", una dintre categoriile tale");
        }
        if (kind.equals("CATEGORY")) {
            return "Din " + label(s.item().category()) + ", una dintre categoriile tale";
        }
        return "Popular acum";
    }

    private static double priceFit(Candidate item, double logPrice) {
        BigDecimal price = item.buyNowPrice() != null ? item.buyNowPrice() : item.currentPrice();
        if (price == null || price.signum() <= 0) {
            return 0.5;
        }
        double diff = Math.log10(price.doubleValue()) - logPrice;
        return Math.exp(-(diff * diff) / (2 * 0.4 * 0.4));
    }

    // bids + 2 x watchers, per active item (shared like the candidates; a new watcher shows within the cache time)
    private Map<Integer, Double> popularity() {
        return searchCache.value("feed-popularity", this::loadPopularity);
    }

    @SuppressWarnings("unchecked")
    private Map<Integer, Double> loadPopularity() {
        Map<Integer, Double> result = new HashMap<>();
        ((List<Object[]>) entityManager.createNativeQuery("""
                SELECT i.id, (SELECT COUNT(*) FROM bids b WHERE b.item_id = i.id) + 2 * (SELECT COUNT(*) FROM watched_items w WHERE w.item_id = i.id)
                FROM items i WHERE i.active""").getResultList())
                .forEach(r -> result.put(((Number) r[0]).intValue(), ((Number) r[1]).doubleValue()));
        return Map.copyOf(result);
    }

    @SuppressWarnings("unchecked")
    private java.util.Set<Integer> recentlySeen(String username) {
        return ((List<Number>) entityManager.createNativeQuery("""
                        SELECT v.item_id FROM item_views v JOIN users u ON u.id = v.user_id
                        WHERE u.username = :u AND v.last_seen > :since""")
                .setParameter("u", username).setParameter("since", LocalDateTime.now().minusDays(2)).getResultList())
                .stream().map(Number::intValue).collect(Collectors.toSet());
    }

    private static List<Interest> topCategories(InterestService.Profile profile) {
        double total = profile.categories().values().stream().mapToDouble(Double::doubleValue).sum();
        if (total <= 0) {
            return List.of();
        }
        return profile.categories().entrySet().stream()
                .sorted(Map.Entry.<Category, Double>comparingByValue().reversed())
                .limit(4)
                .map(e -> new Interest(label(e.getKey()), Math.round(e.getValue() * 1000 / total) / 10.0))
                .toList();
    }

    private static List<String> topWords(InterestService.Profile profile) {
        return profile.tokens().entrySet().stream()
                .sorted(Map.Entry.<String, Double>comparingByValue().reversed())
                .limit(6)
                .map(e -> profile.words().getOrDefault(e.getKey(), e.getKey()))
                .toList();
    }

    private static String label(Category category) {
        return category.getLabel();
    }

    private static String shorten(String name) {
        return name.length() > 40 ? name.substring(0, 38) + "..." : name;
    }

    private static double round(double value) {
        return Math.round(value * 1000) / 1000.0;
    }
}
