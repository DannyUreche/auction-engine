package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Random;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

// The feed learns: on a catalog of 800 generated listings, a new user who keeps looking at sport clothing sees more
// and more of it, while the feed keeps some variety (exploration places) and explains each pick.
@SpringBootTest
@Transactional
class RecommendationEngineTest {

    // Words of sport clothing (stemmed like InterestService does): "hanorac sport", "colanti de alergare", "trening"...
    static final Set<String> SPORT_CLOTHING = Set.of("sport", "alerg", "colan", "hanor", "treni", "adida");

    @Autowired
    private DemoDataService demoDataService;
    @Autowired
    private RecommendationService recommendationService;
    @Autowired
    private InterestService interestService;
    @Autowired
    private ItemRepository itemRepository;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private EntityManager entityManager;

    static boolean sportClothing(Item item) {
        return (item.getCategory().name().equals("IMBRACAMINTE_INCALTAMINTE") || item.getCategory().name().equals("SPORT_SANATATE"))
                && InterestService.tokens(item.getName()).stream().anyMatch(SPORT_CLOTHING::contains);
    }

    // Share of sport clothing among the personal places. Exploration places are left out: they come from whatever
    // categories the user shows little interest in at that moment, so they may or may not be sport clothing (a sport
    // category with little affinity yet), and counting them made the share jump by two cards between rounds.
    static double share(RecommendationService.Feed feed) {
        List<RecommendationService.FeedItem> personal = feed.items().stream().filter(f -> !f.kind().equals("EXPLORE")).toList();
        return personal.stream().filter(f -> sportClothing(f.item())).count() / (double) personal.size();
    }

    // Gradual by design: the more you look, the more personal the feed; bidding or watching counts faster than looking
    @Test
    void confidenceGrowsWithHistory() {
        double fourLooks = RecommendationService.confidence(4 * 3, 0);   // 4 visits, 2 minutes each
        double eightLooks = RecommendationService.confidence(8 * 3, 0);
        double twentyLooks = RecommendationService.confidence(20 * 3, 0);
        assertThat(RecommendationService.confidence(0, 0)).isZero();
        assertThat(fourLooks).isBetween(0.4, 0.7);
        assertThat(eightLooks).isGreaterThan(fourLooks + 0.1);
        assertThat(twentyLooks).isGreaterThan(0.95);
        assertThat(RecommendationService.confidence(0, 6)).isGreaterThan(RecommendationService.confidence(6, 0) + 0.3); // one bid
    }

    @Test
    void wordsAreNormalizedAndStemmed() {
        assertThat(InterestService.tokens("Hanorac sport Nike, negru")).containsExactly("hanor", "sport", "nike");
        assertThat(InterestService.tokens("Colanți de alergare 2024")).containsExactly("colan", "alerg");
        assertThat(InterestService.tokens("Pantofi sportivi")).contains("sport");
    }

    @Test
    void feedMovesTowardsWhatTheUserKeepsLookingAt() {
        demoDataService.generateBulk(800, false);
        User user = new User();
        user.setUsername("reco_" + UUID.randomUUID().toString().substring(0, 8));
        user.setEmail(user.getUsername() + "@test.ro");
        user.setPassword("x");
        userRepository.save(user);
        entityManager.flush();

        List<Item> sportItems = new ArrayList<>(itemRepository.findByActiveTrueOrderByEndTimeAsc().stream()
                .filter(RecommendationEngineTest::sportClothing).toList());
        Collections.shuffle(sportItems, new Random(7));
        assertThat(sportItems).hasSizeGreaterThan(40);

        RecommendationService.Feed before = recommendationService.feed(user.getUsername(), 0, 12);
        assertThat(before.personalized()).isFalse();
        double baseline = share(before);

        // Five rounds: each round the user opens 4 sport clothing listings and spends ~2 minutes on each
        List<Double> shares = new ArrayList<>();
        for (int round = 0; round < 5; round++) {
            for (Item item : sportItems.subList(round * 4, round * 4 + 4)) {
                interestService.recordView(user.getUsername(), item.getId(), true);
            }
            entityManager.createNativeQuery("UPDATE item_views SET seconds = 120 WHERE user_id = :u").setParameter("u", user.getId()).executeUpdate();
            shares.add(share(recommendationService.feed(user.getUsername(), 0, 12)));
        }
        System.out.printf("Sport clothing in the top 12: before %.0f%%, after each round %s%n", baseline * 100,
                shares.stream().map(s -> Math.round(s * 100) + "%").toList());

        RecommendationService.Feed after = recommendationService.feed(user.getUsername(), 0, 12);
        assertThat(after.personalized()).isTrue();
        assertThat(baseline).isLessThan(0.4);
        assertThat(shares.getLast()).isGreaterThanOrEqualTo(0.6).isGreaterThan(baseline + 0.3);
        // It never goes back: each round at least as much as the one before (one card of tolerance)
        for (int i = 1; i < shares.size(); i++) {
            assertThat(shares.get(i)).isGreaterThanOrEqualTo(shares.get(i - 1) - 0.09);
        }
        // Still some variety: exploration places from other categories, no duplicates, reasons given
        assertThat(after.items()).anyMatch(f -> f.kind().equals("EXPLORE"));
        assertThat(after.items().stream().map(f -> f.item().getId()).distinct().count()).isEqualTo(after.items().size());
        assertThat(after.items()).anyMatch(f -> f.reason().startsWith("Seamana cu"));
        // The detected interests name sport clothing words
        assertThat(after.words()).anyMatch(w -> SPORT_CLOTHING.stream().anyMatch(w::startsWith));
    }
}
