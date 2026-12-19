package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.DbEconomy;
import com.DannyU.auction_engine.service.DbTraffic;
import com.DannyU.auction_engine.service.JwtService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.oneOf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// The database meter (admin tab "Baza de date"), its warning level and the cleanup
@SpringBootTest(properties = "app.admin-usernames=" + AdminApiTest.ADMIN)
@AutoConfigureMockMvc
@Transactional
class DbUsageApiTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private JdbcTemplate jdbc;
    @Autowired
    private ItemRepository itemRepository;
    @Autowired
    private DbEconomy dbEconomy;

    private User admin;
    private User someone;

    @BeforeEach
    void setUp() {
        admin = createUser(AdminApiTest.ADMIN);
        someone = createUser("db_" + UUID.randomUUID().toString().substring(0, 8));
    }

    @Test
    void reportAndLevelAreForAdminsOnly() throws Exception {
        mockMvc.perform(get("/api/admin/db/level")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/admin/db").header("Authorization", bearer(someone))).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/admin/db/cleanup").header("Authorization", bearer(someone))).andExpect(status().isForbidden());

        mockMvc.perform(get("/api/admin/db").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.report.usage.transfer.budget").value(5000.0))
                .andExpect(jsonPath("$.report.usage.compute.budget").value(100.0))
                .andExpect(jsonPath("$.report.usage.level").value(oneOf("OK", "WATCH", "WARNING", "CRITICAL")))
                .andExpect(jsonPath("$.report.storage.limitBytes").value(1024L * 1024 * 1024))
                .andExpect(jsonPath("$.report.storage.databaseBytes").value(greaterThan(0)))
                .andExpect(jsonPath("$.report.days.length()").value(LocalDateTime.now(java.time.ZoneOffset.UTC).getDayOfMonth()));
        // the report measured the size: the level (read from memory) has it now
        mockMvc.perform(get("/api/admin/db/level").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.storagePercent").isNumber())
                .andExpect(jsonPath("$.warnings").isArray());
    }

    // The economy mode: admins switch it (audit log), and while it is on the heavy public reads that came through
    // Cloudflare share a small allowance for the whole site; admins and requests from elsewhere are never limited
    @Test
    void theEconomyModeLimitsHeavyPublicReadsWhileItIsOn() throws Exception {
        mockMvc.perform(post("/api/admin/db/economy").header("Authorization", bearer(someone))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"mode\":\"ON\"}"))
                .andExpect(status().isForbidden());
        try {
            mockMvc.perform(post("/api/admin/db/economy").header("Authorization", bearer(admin))
                            .contentType(MediaType.APPLICATION_JSON).content("{\"mode\":\"ON\"}"))
                    .andExpect(status().isOk())
                    .andExpect(jsonPath("$.active").value(true))
                    .andExpect(jsonPath("$.mode").value("ON"))
                    .andExpect(jsonPath("$.heavyReadsPerMinute").value(30));
            mockMvc.perform(get("/api/admin/db/level").header("Authorization", bearer(admin)))
                    .andExpect(jsonPath("$.economy").value(true));
            mockMvc.perform(get("/api/admin/db").header("Authorization", bearer(admin)))
                    .andExpect(jsonPath("$.economy.reason").value("Pornit de un administrator."));
            mockMvc.perform(get("/api/admin/audit").header("Authorization", bearer(admin)))
                    .andExpect(jsonPath("$[0].action").value("SET_DB_ECONOMY"))
                    .andExpect(jsonPath("$[0].details").value("Mod economic: pornit"));

            // the allowance (30 a minute, a minute's worth at once), then 429 for a minute
            MvcResult refused = null;
            int allowed = 0;
            while (refused == null && allowed < 100) {
                MvcResult result = mockMvc.perform(get("/api/items").param("size", "1").header("CF-Connecting-IP", "203.0.113.9")).andReturn();
                if (result.getResponse().getStatus() == 429) {
                    refused = result;
                } else {
                    assertThat(result.getResponse().getStatus()).isEqualTo(200);
                    allowed++;
                }
            }
            assertThat(refused).isNotNull();
            assertThat(allowed).isGreaterThanOrEqualTo(30);
            assertThat(refused.getResponse().getHeader("Retry-After")).isEqualTo("60");
            assertThat(refused.getResponse().getContentAsString(StandardCharsets.UTF_8)).contains("peste un minut");

            mockMvc.perform(get("/api/items").param("size", "1").header("CF-Connecting-IP", "203.0.113.9")
                    .header("Authorization", bearer(admin))).andExpect(status().isOk());
            mockMvc.perform(get("/api/items").param("size", "1")).andExpect(status().isOk());
        } finally {
            dbEconomy.setMode(DbEconomy.Mode.AUTO);
        }
        assertThat(dbEconomy.active()).isFalse();
    }

    // Every request that used the database is counted under its route (CountingSocketFactory + the observation handler)
    @Test
    void requestsAreMeteredPerRoute() throws Exception {
        mockMvc.perform(get("/api/items/search").param("q", "ceas")).andExpect(status().isOk());
        assertThat(DbTraffic.pending()).containsKey("GET /api/items/search");
        assertThat(DbTraffic.pending().get("GET /api/items/search").received()).isPositive();
    }

    // The item page asks for a few of the seller's running listings, not their whole profile with every listing ever
    @Test
    void itemPageGetsOnlyTheSellersActiveListings() throws Exception {
        Item older = listing(someone, "Lampa veche", true);
        Item newer = listing(someone, "Radio vechi", true);
        listing(someone, "Ceas vandut", false);
        listing(admin, "Obiectul altcuiva", true);

        mockMvc.perform(get("/api/items/by-seller").param("username", someone.getUsername()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].id").value(newer.getId()))
                .andExpect(jsonPath("$[1].id").value(older.getId()));
        mockMvc.perform(get("/api/items/by-seller").param("username", someone.getUsername()).param("size", "1"))
                .andExpect(jsonPath("$.length()").value(1));
        mockMvc.perform(get("/api/items/by-seller").param("username", "nimeni_" + UUID.randomUUID()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
    }

    // Render's health checker used to ask for /api/items/active every few seconds (~280 KB out of the database each
    // time); if a dashboard still points there, it gets an empty list without a query
    @Test
    void renderHealthCheckDoesNotReadListings() throws Exception {
        listing(someone, "Lampa veche", true);
        mockMvc.perform(get("/api/items/active").header("User-Agent", "Render/1.0"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(0));
        mockMvc.perform(get("/api/items/active").header("User-Agent", "Mozilla/5.0"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(greaterThan(0)));
        mockMvc.perform(get("/api/health").header("User-Agent", "Render/1.0")).andExpect(status().isOk());
    }

    @Test
    void cleanupDeletesOnlyWhatNobodyUses() throws Exception {
        LocalDateTime now = LocalDateTime.now();
        int expired = token(now.minusDays(3), false);
        int used = token(now.plusMinutes(20), true);
        int valid = token(now.plusMinutes(20), false);
        int oldRead = notification(now.minusDays(120), true, "OUTBID");
        int oldUnread = notification(now.minusDays(120), false, "OUTBID");
        int oldModeration = notification(now.minusDays(120), true, "MODERATION");
        int recentRead = notification(now.minusDays(10), true, "OUTBID");
        String orphanOld = image(now.minusDays(5));
        String orphanFresh = image(now.minusHours(2));

        mockMvc.perform(post("/api/admin/db/cleanup").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.by").value(AdminApiTest.ADMIN))
                .andExpect(jsonPath("$.rules[0].label").value("Linkuri de resetare a parolei"))
                .andExpect(jsonPath("$.deleted").value(greaterThan(0)));

        assertThat(exists("password_reset_tokens", "id", expired)).isFalse();
        assertThat(exists("password_reset_tokens", "id", used)).isFalse();
        assertThat(exists("password_reset_tokens", "id", valid)).isTrue();
        assertThat(exists("notifications", "id", oldRead)).isFalse();
        assertThat(exists("notifications", "id", oldUnread)).isTrue();
        assertThat(exists("notifications", "id", oldModeration)).isTrue();
        assertThat(exists("notifications", "id", recentRead)).isTrue();
        assertThat(exists("item_images", "filename", orphanOld)).isFalse();
        // a photo uploaded a moment ago may still be on its way into a listing
        assertThat(exists("item_images", "filename", orphanFresh)).isTrue();

        mockMvc.perform(get("/api/admin/audit").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$[0].action").value("DB_CLEANUP"));
        mockMvc.perform(get("/api/admin/db").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$.lastCleanup.by").value(AdminApiTest.ADMIN));
    }

    private Item listing(User seller, String name, boolean active) {
        Item item = new Item();
        item.setName(name);
        item.setStartPrice(new BigDecimal("100.00"));
        item.setCurrentPrice(new BigDecimal("100.00"));
        item.setSeller(seller);
        item.setEndTime(LocalDateTime.now().plusHours(active ? 1 : -1));
        item.setActive(active);
        return itemRepository.save(item);
    }

    private int token(LocalDateTime expiresAt, boolean used) {
        return jdbc.queryForObject("INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, used) VALUES (?, ?, ?, ?) RETURNING id",
                Integer.class, someone.getId(), UUID.randomUUID().toString().replace("-", ""), Timestamp.valueOf(expiresAt), used);
    }

    private int notification(LocalDateTime createdAt, boolean read, String type) {
        return jdbc.queryForObject("INSERT INTO notifications (user_id, type, message, read, created_at) VALUES (?, ?, 'test', ?, ?) RETURNING id",
                Integer.class, someone.getId(), type, read, Timestamp.valueOf(createdAt));
    }

    private String image(LocalDateTime createdAt) {
        String filename = "cleanup-test-" + UUID.randomUUID() + ".jpg";
        jdbc.update("INSERT INTO item_images (filename, content_type, data, created_at) VALUES (?, 'image/jpeg', ?, ?)",
                filename, new byte[]{1, 2, 3}, Timestamp.valueOf(createdAt));
        return filename;
    }

    private boolean exists(String table, String column, Object value) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS (SELECT 1 FROM " + table + " WHERE " + column + " = ?)", Boolean.class, value));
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
}
