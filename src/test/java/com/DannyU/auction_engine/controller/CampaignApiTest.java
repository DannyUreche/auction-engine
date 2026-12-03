package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.entity.WatchedItem;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.repository.WatchedItemRepository;
import com.DannyU.auction_engine.service.CampaignService;
import com.DannyU.auction_engine.service.JwtService;
import com.DannyU.auction_engine.service.SeasonalCalendar;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Seasonal campaigns: the calendar dates, enrolling an item, the discount applied at the start and removed at the end
@SpringBootTest(properties = "app.admin-usernames=" + CampaignApiTest.ADMIN)
@AutoConfigureMockMvc
@Transactional
class CampaignApiTest {

    static final String ADMIN = "admin_test_campaign";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private ItemRepository itemRepository;
    @Autowired
    private WatchedItemRepository watchedItemRepository;
    @Autowired
    private CampaignService campaignService;
    @Autowired
    private EntityManager entityManager;

    @Test
    void calendarDates() {
        assertThat(SeasonalCalendar.orthodoxEaster(2025)).isEqualTo(LocalDate.of(2025, 4, 20));
        assertThat(SeasonalCalendar.orthodoxEaster(2026)).isEqualTo(LocalDate.of(2026, 4, 12));
        assertThat(SeasonalCalendar.orthodoxEaster(2027)).isEqualTo(LocalDate.of(2027, 5, 2));
        SeasonalCalendar.Event blackFriday = SeasonalCalendar.forYear(2026).stream().filter(e -> e.theme().equals("BLACK_FRIDAY")).findFirst().orElseThrow();
        // Friday 27 November 00:00 in Bucharest (UTC+2) until Monday 30 November 23:59:59
        assertThat(blackFriday.startsAt()).isEqualTo(LocalDateTime.of(2026, 11, 26, 22, 0));
        assertThat(blackFriday.endsAt()).isEqualTo(LocalDateTime.of(2026, 11, 30, 21, 59, 59));
        // Easter: summer time in Bucharest (UTC+3)
        SeasonalCalendar.Event easter = SeasonalCalendar.forYear(2026).stream().filter(e -> e.theme().equals("EASTER")).findFirst().orElseThrow();
        assertThat(easter.startsAt()).isEqualTo(LocalDateTime.of(2026, 4, 2, 21, 0));
    }

    @Test
    void discountIsAppliedDuringTheCampaignAndRemovedAfter() throws Exception {
        user(ADMIN);
        User seller = user("vanzator");
        User watcher = user("fan");
        User stranger = user("strain");
        Item item = item(seller, "1000");
        Item noBuyNow = item(seller, null);
        WatchedItem watch = new WatchedItem();
        watch.setUser(watcher);
        watch.setItem(item);
        watchedItemRepository.save(watch);

        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        String created = mockMvc.perform(post("/api/admin/campaigns").header("Authorization", bearer(ADMIN)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Test reduceri\",\"theme\":\"CUSTOM\",\"startsAt\":\"" + now.plusHours(1) + "\",\"endsAt\":\""
                                + now.plusHours(3) + "\",\"maxDiscount\":40}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("UPCOMING"))
                .andReturn().getResponse().getContentAsString();
        int id = com.jayway.jsonpath.JsonPath.read(created, "$.id");
        String slug = com.jayway.jsonpath.JsonPath.read(created, "$.slug");
        String enroll = "/api/campaigns/" + id + "/items/";

        // Only the seller, only with a buy-now price, only within the campaign's maximum
        mockMvc.perform(put(enroll + item.getId()).header("Authorization", bearer(stranger.getUsername())).contentType(MediaType.APPLICATION_JSON)
                .content("{\"discountPercent\":20}")).andExpect(status().isBadRequest());
        mockMvc.perform(put(enroll + noBuyNow.getId()).header("Authorization", bearer(seller.getUsername())).contentType(MediaType.APPLICATION_JSON)
                .content("{\"discountPercent\":20}")).andExpect(status().isBadRequest());
        mockMvc.perform(put(enroll + item.getId()).header("Authorization", bearer(seller.getUsername())).contentType(MediaType.APPLICATION_JSON)
                .content("{\"discountPercent\":60}")).andExpect(status().isBadRequest());
        mockMvc.perform(put(enroll + item.getId()).header("Authorization", bearer(seller.getUsername())).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"discountPercent\":25}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.applied").value(false))
                .andExpect(jsonPath("$.discountedBuyNow").value(750.0));
        mockMvc.perform(get("/api/campaigns/item/" + item.getId()).header("Authorization", bearer(seller.getUsername())))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.eligible").value(true))
                .andExpect(jsonPath("$.enrollments[0].discountPercent").value(25));
        // While enrolled, the item can't be edited
        mockMvc.perform(put("/api/items/" + item.getId()).header("Authorization", bearer(seller.getUsername())).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Alt nume\",\"startPrice\":100,\"buyNowPrice\":2000}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.eroare").value(org.hamcrest.Matchers.containsString("Test reduceri")));

        // Start: the buy-now price drops, the watcher is told, the deal is public
        campaignService.startAndFinish(now.plusHours(2));
        entityManager.flush();
        entityManager.clear();
        assertThat(itemRepository.findById(item.getId()).orElseThrow().getBuyNowPrice()).isEqualByComparingTo("750");
        Number notified = (Number) entityManager.createNativeQuery("SELECT COUNT(*) FROM notifications WHERE user_id = :u AND type = 'DEAL'")
                .setParameter("u", watcher.getId()).getSingleResult();
        assertThat(notified.intValue()).isEqualTo(1);
        mockMvc.perform(get("/api/campaigns/" + slug))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].item.id").value(item.getId()))
                .andExpect(jsonPath("$.items[0].originalBuyNow").value(1000.0))
                .andExpect(jsonPath("$.items[0].applied").value(true));

        // End: the original price comes back
        campaignService.startAndFinish(now.plusHours(3).plusSeconds(1));
        entityManager.flush();
        entityManager.clear();
        assertThat(itemRepository.findById(item.getId()).orElseThrow().getBuyNowPrice()).isEqualByComparingTo("1000");
    }

    @Test
    void leavingARunningCampaignRestoresThePrice() throws Exception {
        User seller = user("vanzator");
        Item item = item(seller, "333");
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        CampaignService.Campaign campaign = campaignService.create("Reducere scurta", "CUSTOM", null, now.minusMinutes(5), now.plusDays(1), 50);
        mockMvc.perform(put("/api/campaigns/" + campaign.id() + "/items/" + item.getId()).header("Authorization", bearer(seller.getUsername()))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"discountPercent\":10}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.applied").value(true))
                .andExpect(jsonPath("$.discountedBuyNow").value(300.0));
        // Another campaign's preview starts from the original price, not the discounted one
        mockMvc.perform(get("/api/campaigns/item/" + item.getId()).header("Authorization", bearer(seller.getUsername())))
                .andExpect(jsonPath("$.baseBuyNow").value(333.0));
        mockMvc.perform(get("/api/campaigns/deals"))
                .andExpect(jsonPath("$[?(@.itemId == " + item.getId() + ")].discountPercent").value(10));
        mockMvc.perform(delete("/api/campaigns/" + campaign.id() + "/items/" + item.getId()).header("Authorization", bearer(seller.getUsername())))
                .andExpect(status().isNoContent());
        entityManager.flush();
        entityManager.clear();
        assertThat(itemRepository.findById(item.getId()).orElseThrow().getBuyNowPrice()).isEqualByComparingTo("333");
    }

    private User user(String prefix) {
        User user = new User();
        user.setUsername(prefix.startsWith("admin_") ? prefix : prefix + "_" + UUID.randomUUID().toString().substring(0, 8));
        user.setEmail(user.getUsername() + "@test.ro");
        user.setPassword("x");
        return userRepository.save(user);
    }

    private String bearer(String username) {
        return "Bearer " + jwtService.generateToken(username);
    }

    private Item item(User seller, String buyNow) {
        Item item = new Item();
        item.setName("Obiect la reducere");
        item.setStartPrice(new BigDecimal("100"));
        item.setCurrentPrice(new BigDecimal("100"));
        item.setBuyNowPrice(buyNow == null ? null : new BigDecimal(buyNow));
        item.setSeller(seller);
        item.setCategory(Category.DIVERSE);
        item.setEndTime(LocalDateTime.now().plusDays(3));
        return itemRepository.save(item);
    }
}
