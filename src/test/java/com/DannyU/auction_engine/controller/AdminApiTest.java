package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.BidRepository;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.AuctionEvent;
import com.DannyU.auction_engine.service.BidService;
import com.DannyU.auction_engine.service.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.greaterThanOrEqualTo;
import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Pagina de administrare: acces doar pentru admini, statistici, inchidere si stergere obiecte
@SpringBootTest(properties = "app.admin-usernames=" + AdminApiTest.ADMIN)
@AutoConfigureMockMvc
@Transactional
@RecordApplicationEvents
class AdminApiTest {

    static final String ADMIN = "admin_test_principal";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private ItemRepository itemRepository;
    @Autowired
    private BidRepository bidRepository;
    @Autowired
    private BidService bidService;
    @Autowired
    private ApplicationEvents events;
    @Autowired
    private jakarta.persistence.EntityManager entityManager;

    private User admin;
    private User seller;
    private User bidder;

    @BeforeEach
    void setUp() {
        admin = createUser(ADMIN);
        seller = createUser("vanzator_" + UUID.randomUUID().toString().substring(0, 8));
        bidder = createUser("ofertant_" + UUID.randomUUID().toString().substring(0, 8));
    }

    @Test
    void doarAdminulAreAcces() throws Exception {
        mockMvc.perform(get("/api/admin/stats"))
                .andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/admin/stats").header("Authorization", bearer(seller)))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.eroare").value("Nu ai drepturi de administrator!"));
        mockMvc.perform(delete("/api/admin/items/1").header("Authorization", bearer(seller)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/stats").header("Authorization", bearer(admin)))
                .andExpect(status().isOk());
    }

    @Test
    void profilulSpuneCineEAdmin() throws Exception {
        mockMvc.perform(get("/api/users/me").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$.admin").value(true))
                .andExpect(jsonPath("$.email").value(admin.getEmail()));
        mockMvc.perform(get("/api/users/me").header("Authorization", bearer(seller)))
                .andExpect(jsonPath("$.admin").value(false));
    }

    @Test
    void statisticileSiListeleContinDateleNoi() throws Exception {
        Item item = createItem(seller);
        bidService.placeBid(item.getId(), bidder.getUsername(), new BigDecimal("150.00"));

        mockMvc.perform(get("/api/admin/stats").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.users").value(org.hamcrest.Matchers.greaterThanOrEqualTo(3)))
                .andExpect(jsonPath("$.activeItems").value(org.hamcrest.Matchers.greaterThanOrEqualTo(1)));

        mockMvc.perform(get("/api/admin/users").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.username == '%s')].itemsCount".formatted(seller.getUsername())).value(1))
                .andExpect(jsonPath("$[?(@.username == '%s')].bidsCount".formatted(bidder.getUsername())).value(1))
                .andExpect(jsonPath("$[?(@.username == '%s')].email".formatted(bidder.getUsername())).value(bidder.getEmail()))
                .andExpect(jsonPath("$[?(@.username == '%s')].admin".formatted(ADMIN)).value(true));

        mockMvc.perform(get("/api/admin/items").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(item.getId()))
                .andExpect(jsonPath("$[0].seller").value(seller.getUsername()))
                .andExpect(jsonPath("$[0].bidsCount").value(1));
    }

    // The tables show the newest rows, `limit` at a time, and search on the server (name, seller, winner, id)
    @Test
    void adminListsSearchOnTheServerWithALimit() throws Exception {
        Item first = createItem(seller);
        Item second = createItem(seller);
        second.setName("Ceas_unic_" + UUID.randomUUID().toString().substring(0, 6));
        itemRepository.save(second);

        mockMvc.perform(get("/api/admin/items").param("limit", "1").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(second.getId()));
        mockMvc.perform(get("/api/admin/items").param("q", second.getName().toLowerCase()).header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].id").value(second.getId()));
        mockMvc.perform(get("/api/admin/items").param("q", String.valueOf(first.getId())).header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$[0].id").value(first.getId()));
        mockMvc.perform(get("/api/admin/items").param("q", seller.getUsername()).header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$", hasSize(2)));
        // % and _ are plain characters, not wildcards ("Ceas%unic" would find "Ceas_unic_..." otherwise)
        mockMvc.perform(get("/api/admin/items").param("q", "Ceas%unic").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$", hasSize(0)));

        mockMvc.perform(get("/api/admin/users").param("q", bidder.getEmail()).header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].username").value(bidder.getUsername()))
                .andExpect(jsonPath("$[0].admin").value(false));
        mockMvc.perform(get("/api/admin/users").param("q", ADMIN).header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$[0].admin").value(true));
    }

    @Test
    void adminulInchideLicitatiaImediat() throws Exception {
        Item item = createItem(seller);
        bidService.placeBid(item.getId(), bidder.getUsername(), new BigDecimal("150.00"));

        mockMvc.perform(post("/api/admin/items/" + item.getId() + "/close").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.active").value(false))
                .andExpect(jsonPath("$.winner").value(bidder.getUsername()));

        assertThat(item.getActive()).isFalse();
        assertThat(item.getWinner().getId()).isEqualTo(bidder.getId());

        // A doua oara nu se mai poate
        mockMvc.perform(post("/api/admin/items/" + item.getId() + "/close").header("Authorization", bearer(admin)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.eroare").value("Licitatia este deja inchisa!"));
    }

    @Test
    void adminulStergeObiectulCuTotCuOferte() throws Exception {
        Item item = createItem(seller);
        bidService.placeBid(item.getId(), bidder.getUsername(), new BigDecimal("150.00"));
        Integer itemId = item.getId();

        mockMvc.perform(delete("/api/admin/items/" + itemId).header("Authorization", bearer(admin)).contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("{\"ground\": \"OTHER\", \"explanation\": \"Test: incalcarea termenilor de utilizare.\"}"))
                .andExpect(status().isNoContent());

        assertThat(itemRepository.findById(itemId)).isEmpty();
        assertThat(bidRepository.countByItemId(itemId)).isZero();
        assertThat(events.stream(AuctionEvent.class)).contains(AuctionEvent.deleted(itemId));

        mockMvc.perform(delete("/api/admin/items/" + itemId).header("Authorization", bearer(admin)).contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("{\"ground\": \"OTHER\", \"explanation\": \"Test: incalcarea termenilor de utilizare.\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.eroare").value("Obiectul nu a fost gasit!"));
    }

    @Test
    void graficeleAuDateleCorecte() throws Exception {
        mockMvc.perform(get("/api/admin/charts").header("Authorization", bearer(seller))).andExpect(status().isForbidden());
        removeExistingDemoData();
        mockMvc.perform(post("/api/admin/demo-data").header("Authorization", bearer(admin))).andExpect(status().isOk());

        mockMvc.perform(get("/api/admin/charts").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.bidsPerDay.length()").value(14))
                .andExpect(jsonPath("$.salesByCategory[0].label").isNotEmpty())
                .andExpect(jsonPath("$.salesByCategory[0].value").isNumber())
                .andExpect(jsonPath("$.topSellers.length()").value(org.hamcrest.Matchers.lessThanOrEqualTo(5)))
                .andExpect(jsonPath("$.topSellers[0].username").isNotEmpty());
    }

    @Test
    void adminActionsAreInTheAuditLog() throws Exception {
        mockMvc.perform(post("/api/admin/users/" + seller.getId() + "/block").header("Authorization", bearer(admin)).contentType(org.springframework.http.MediaType.APPLICATION_JSON).content("{\"ground\": \"OTHER\", \"explanation\": \"Test: incalcarea termenilor de utilizare.\"}"))
                .andExpect(status().isNoContent());
        mockMvc.perform(post("/api/admin/users/" + seller.getId() + "/unblock").header("Authorization", bearer(admin)))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/admin/audit").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].action").value("UNBLOCK_USER"))
                .andExpect(jsonPath("$[0].admin").value(admin.getUsername()))
                .andExpect(jsonPath("$[0].targetLabel").value(seller.getUsername()))
                .andExpect(jsonPath("$[1].action").value("BLOCK_USER"));
        mockMvc.perform(get("/api/admin/audit").header("Authorization", bearer(seller))).andExpect(status().isForbidden());
    }

    @Test
    void emailStatusAndTestEmailWithoutSmtp() throws Exception {
        mockMvc.perform(get("/api/admin/email").header("Authorization", bearer(seller)))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/email").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.configured").value(false));
        // Without MAIL_HOST the test email explains what is missing instead of failing silently
        mockMvc.perform(post("/api/admin/email/test").header("Authorization", bearer(admin)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.eroare").value(org.hamcrest.Matchers.containsString("MAIL_HOST")));
    }

    @Test
    void adminulGenereazaSiStergeDateleDemo() throws Exception {
        removeExistingDemoData();
        mockMvc.perform(post("/api/admin/demo-data").header("Authorization", bearer(seller)))
                .andExpect(status().isForbidden());

        mockMvc.perform(post("/api/admin/demo-data").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items").value(148));
        // The catalog puts at least two listings in every category, each with photos and a description
        // (checked in the database: the public list endpoints are paged)
        java.util.List<Item> demoActive = itemRepository.findByActiveTrueOrderByEndTimeAsc().stream()
                .filter(item -> item.getSeller().getUsername().startsWith("demo_")).toList();
        // (plus the 3 the admin has just won in the demo activity: those auctions are closed now)
        java.util.List<Item> wonByAdmin = itemRepository.findByWinnerUsernameOrderByEndTimeDesc(ADMIN);
        for (Category category : Category.values()) {
            long listed = demoActive.stream().filter(item -> item.getCategory() == category).count()
                    + wonByAdmin.stream().filter(item -> item.getCategory() == category).count();
            assertThat(listed).as(category.name()).isGreaterThanOrEqualTo(2);
        }
        assertThat(demoActive).noneMatch(item -> item.getImageUrl() == null);
        assertThat(demoActive.stream().filter(item -> item.getAuctionType() == com.DannyU.auction_engine.entity.AuctionType.DUTCH)).hasSize(9);
        mockMvc.perform(get("/api/users/demo_ana/profile"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.email").doesNotExist());
        mockMvc.perform(get("/api/admin/demo-data").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$.exists").value(true));

        // The admin who pressed the button gets activity of their own (DemoActivityService)
        BigDecimal balanceBefore = new BigDecimal("10000.00");
        assertThat(itemRepository.findBySellerUsernameOrderByIdDesc(ADMIN)).hasSize(4);
        assertThat(itemRepository.findByWinnerUsernameOrderByEndTimeDesc(ADMIN)).hasSize(3);
        mockMvc.perform(get("/api/items/watched").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(6)));
        mockMvc.perform(get("/api/notifications").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unread", greaterThanOrEqualTo(5)));
        mockMvc.perform(get("/api/collections/mine").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$", hasSize(1)));
        // ...and the whole site has a live show and answered questions
        mockMvc.perform(get("/api/shows")).andExpect(status().isOk())
                .andExpect(jsonPath("$.length()", greaterThanOrEqualTo(1)));

        // A doua oara nu se dubleaza
        mockMvc.perform(post("/api/admin/demo-data").header("Authorization", bearer(admin)))
                .andExpect(status().isBadRequest());

        // 148 listings + the 6 lots of the two demo live shows
        mockMvc.perform(delete("/api/admin/demo-data").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items").value(154))
                .andExpect(jsonPath("$.remaining").value(0));
        // in batches: a small batch leaves the rest for the next call
        mockMvc.perform(post("/api/admin/demo-data").header("Authorization", bearer(admin))).andExpect(status().isOk());
        mockMvc.perform(delete("/api/admin/demo-data?batch=50").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$.items").value(50))
                .andExpect(jsonPath("$.remaining").value(104))
                .andExpect(jsonPath("$.exists").value(true));
        removeExistingDemoData();
        mockMvc.perform(get("/api/admin/demo-data").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$.exists").value(false));
        mockMvc.perform(get("/api/users/demo_ana/profile")).andExpect(status().isBadRequest());
        // The admin's demo listings and purchases are gone and the money held or paid for them came back
        assertThat(itemRepository.findBySellerUsernameOrderByIdDesc(ADMIN)).isEmpty();
        assertThat(itemRepository.findByWinnerUsernameOrderByEndTimeDesc(ADMIN)).isEmpty();
        assertThat(userRepository.findByUsername(ADMIN).orElseThrow().getBalance()).isEqualByComparingTo(balanceBefore);
        mockMvc.perform(get("/api/collections/mine").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$", hasSize(0)));
    }

    @Test
    void theBigCatalogComesInBatchesThatShareThePictures() throws Exception {
        removeExistingDemoData();
        mockMvc.perform(post("/api/admin/demo-data/bulk?count=1000").header("Authorization", bearer(admin)))
                .andExpect(status().isBadRequest());
        // Two batches: the second reuses the pictures the first one drew (fixed names), so they stay one per shape+colour
        for (int batch = 0; batch < 2; batch++) {
            mockMvc.perform(post("/api/admin/demo-data/bulk?count=60").header("Authorization", bearer(admin)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.items").value(60))
                    .andExpect(jsonPath("$.exists").value(true));
        }
        Number listings = (Number) entityManager.createNativeQuery(
                "SELECT COUNT(*) FROM item_photos WHERE image_filename LIKE 'demo-bulk-%'").getSingleResult();
        Number pictures = (Number) entityManager.createNativeQuery(
                "SELECT COUNT(*) FROM item_images WHERE filename LIKE 'demo-bulk-%'").getSingleResult();
        Number used = (Number) entityManager.createNativeQuery(
                "SELECT COUNT(DISTINCT image_filename) FROM item_photos WHERE image_filename LIKE 'demo-bulk-%'").getSingleResult();
        assertThat(listings.intValue()).isEqualTo(120);
        assertThat(pictures.intValue()).isEqualTo(used.intValue()).isLessThan(120);

        removeExistingDemoData();
        Number left = (Number) entityManager.createNativeQuery(
                "SELECT COUNT(*) FROM item_images WHERE filename LIKE 'demo-bulk-%'").getSingleResult();
        assertThat(left.intValue()).isZero();
    }

    @Test
    void theMonthlyCatalogSpreadsEndDaysSubcategoriesAndCountiesEvenly() throws Exception {
        removeExistingDemoData();
        // Start from an empty site (the test transaction rolls this back), so the balance can be checked exactly
        entityManager.createNativeQuery("UPDATE items SET active = false WHERE active").executeUpdate();
        mockMvc.perform(post("/api/admin/demo-data/month?count=101").header("Authorization", bearer(admin)))
                .andExpect(status().isBadRequest());
        for (int batch = 0; batch < 3; batch++) {
            mockMvc.perform(post("/api/admin/demo-data/month?count=100").header("Authorization", bearer(admin)))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.items").value(100));
        }
        @SuppressWarnings("unchecked")
        java.util.List<Object[]> rows = entityManager.createNativeQuery("""
                        SELECT i.end_time, i.subcategory_id, i.county, i.category, i.created_at FROM items i
                        JOIN users u ON u.id = i.seller_id WHERE i.active AND u.email LIKE '%@demo.licitatii.live'""")
                .getResultList();
        assertThat(rows).hasSize(300);

        java.time.ZoneId zone = java.time.ZoneId.systemDefault();
        java.time.LocalDate today = java.time.ZonedDateTime.now(com.DannyU.auction_engine.service.DemoDataService.ROMANIA).toLocalDate();
        java.util.Map<java.time.LocalDate, Integer> perDay = new java.util.HashMap<>();
        java.util.Map<Object, Integer> perSub = new java.util.HashMap<>();
        java.util.Map<Object, Integer> perCounty = new java.util.HashMap<>();
        java.util.Set<Object> categories = new java.util.HashSet<>();
        for (Object[] row : rows) {
            java.time.LocalDateTime end = dateTime(row[0]);
            java.time.ZonedDateTime local = end.atZone(zone).withZoneSameInstant(com.DannyU.auction_engine.service.DemoDataService.ROMANIA);
            assertThat(local.getHour()).isEqualTo(20);
            assertThat(local.toLocalDate()).isAfter(today).isBeforeOrEqualTo(today.plusDays(30));
            assertThat(dateTime(row[4])).isBefore(java.time.LocalDateTime.now());
            perDay.merge(local.toLocalDate(), 1, Integer::sum);
            perSub.merge(row[1], 1, Integer::sum);
            perCounty.merge(row[2], 1, Integer::sum);
            categories.add(row[3]);
        }
        // 300 listings: 10 ending on each of the 30 days, every subcategory, all 20 categories, 7-8 per county
        assertThat(perDay).hasSize(30);
        assertThat(perDay.values()).containsOnly(10);
        assertThat(perSub.keySet()).doesNotContainNull().hasSize(299);
        assertThat(java.util.Collections.max(perSub.values())).isLessThanOrEqualTo(2);
        assertThat(categories).hasSize(com.DannyU.auction_engine.entity.Category.values().length);
        assertThat(perCounty).hasSize(com.DannyU.auction_engine.entity.Counties.ALL.size());
        assertThat(java.util.Collections.max(perCounty.values()) - java.util.Collections.min(perCounty.values())).isLessThanOrEqualTo(1);
        // Bids come after the listing was put up
        Number early = (Number) entityManager.createNativeQuery("""
                SELECT COUNT(*) FROM bids b JOIN items i ON i.id = b.item_id JOIN users u ON u.id = i.seller_id
                WHERE i.active AND u.email LIKE '%@demo.licitatii.live' AND b.created_at < i.created_at""").getSingleResult();
        assertThat(early.intValue()).isZero();
    }

    // ---------- Metode ajutatoare ----------

    private static java.time.LocalDateTime dateTime(Object value) {
        return value instanceof java.sql.Timestamp stamp ? stamp.toLocalDateTime() : (java.time.LocalDateTime) value;
    }

    // The local database may already contain demo data (e.g. generated for a presentation).
    // Remove it inside the test transaction; the rollback at the end brings it back.
    private void removeExistingDemoData() throws Exception {
        int remaining;
        do { // the delete runs in batches, like the admin page
            String body = mockMvc.perform(delete("/api/admin/demo-data").header("Authorization", bearer(admin)))
                    .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
            remaining = com.jayway.jsonpath.JsonPath.read(body, "$.remaining");
        } while (remaining > 0);
    }

    private String bearer(User user) {
        return "Bearer " + jwtService.generateToken(user.getUsername());
    }

    private User createUser(String username) {
        User user = new User();
        user.setUsername(username);
        user.setEmail(username + "@test.ro");
        user.setPassword("parola-test");
        return userRepository.save(user);
    }

    private Item createItem(User owner) {
        Item newItem = new Item();
        newItem.setName("Obiect admin test");
        newItem.setStartPrice(new BigDecimal("100.00"));
        newItem.setCurrentPrice(new BigDecimal("100.00"));
        newItem.setSeller(owner);
        newItem.setEndTime(LocalDateTime.now().plusHours(1));
        return itemRepository.save(newItem);
    }

    @Test
    void anAdminNameCanNotBeTakenByRegistering() throws Exception {
        // the role follows the name: a listed name without an account would make whoever registers it an admin
        mockMvc.perform(post("/api/auth/register").contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                        .content("{\"username\": \"" + ADMIN.toUpperCase() + "\", \"email\": \"preia_"
                                + UUID.randomUUID().toString().substring(0, 8) + "@test.ro\", \"password\": \"parola123\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.eroare").value("Acest username nu poate fi folosit. Alege altul."));
    }
}
