package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.ExchangeRateService;
import com.DannyU.auction_engine.service.JwtService;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Saved searches: every filter of the search page, a name, notifications on/off, and a notification only for the
// auctions the search itself would show
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class AlertApiTest {

    private static final String PHONES = "telefoane-mobile-smartphone-uri";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private UserRepository userRepository;
    @MockitoBean
    private ExchangeRateService exchangeRateService;

    private final String word = "cautare" + UUID.randomUUID().toString().substring(0, 6);

    @Test
    void aSavedSearchKeepsEveryFilterAndNotifiesOnlyForWhatItFinds() throws Exception {
        User buyer = createUser("cumparator");
        User seller = createUser("vanzator");

        post("/api/alerts", buyer, "{}").andExpect(status().isBadRequest());
        post("/api/alerts", buyer, "{\"filters\": {\"sort\": \"newest\", \"cur\": \"EUR\"}}").andExpect(status().isBadRequest());
        post("/api/alerts", buyer, "{\"filters\": {\"cat\": \"NU_EXISTA\"}}").andExpect(status().isBadRequest());
        post("/api/alerts", buyer, "{\"filters\": {\"min\": \"500\", \"max\": \"100\"}}").andExpect(status().isBadRequest());

        String search = "{\"q\": \"" + word + "\", \"sub\": \"" + PHONES + "\", \"a.memorie\": \"256 GB\", \"max\": \"500\", "
                + "\"type\": \"buy\", \"sort\": \"newest\", \"view\": \"list\", \"altceva\": \"x\"}";
        String body = post("/api/alerts", buyer, "{\"name\": \"Telefoane bune\", \"filters\": " + search + "}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Telefoane bune"))
                .andExpect(jsonPath("$.notifications").value(true))
                .andExpect(jsonPath("$.filters['a.memorie']").value("256 GB"))
                .andExpect(jsonPath("$.filters.view").doesNotExist())
                .andExpect(jsonPath("$.filters.altceva").doesNotExist())
                .andReturn().getResponse().getContentAsString();
        Integer id = JsonPath.read(body, "$.id");
        // the same search twice is refused (the page parameters that aren't filters don't make it different)
        post("/api/alerts", buyer, "{\"name\": \"Din nou\", \"filters\": " + search.replace("list", "grid") + "}").andExpect(status().isBadRequest());

        // Only the first one is among the search's results: 256 GB, under 500 RON and with "buy now"
        createPhone(seller, "256 GB", 300, 800);
        createPhone(seller, "128 GB", 300, 800);
        createPhone(seller, "256 GB", 900, 1500);
        createPhone(seller, "256 GB", 300, null);
        mockMvc.perform(get("/api/notifications").header("Authorization", bearer(buyer)))
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].type").value("ALERT"))
                .andExpect(jsonPath("$.items[0].message", containsString("Telefoane bune")));
        mockMvc.perform(get("/api/alerts").header("Authorization", bearer(buyer)))
                .andExpect(jsonPath("$", hasSize(1)))
                .andExpect(jsonPath("$[0].matches").value(1))
                .andExpect(jsonPath("$[0].filters.sort").value("newest"));

        // Notifications off: the search stays, nothing new arrives
        mockMvc.perform(put("/api/alerts/" + id).header("Authorization", bearer(seller)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"notifications\": false}")).andExpect(status().isBadRequest());
        mockMvc.perform(put("/api/alerts/" + id).header("Authorization", bearer(buyer)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"Doar de privit\", \"notifications\": false}"))
                .andExpect(jsonPath("$.name").value("Doar de privit"))
                .andExpect(jsonPath("$.notifications").value(false));
        createPhone(seller, "256 GB", 200, 800);
        mockMvc.perform(get("/api/notifications").header("Authorization", bearer(buyer))).andExpect(jsonPath("$.items", hasSize(1)));
        mockMvc.perform(get("/api/alerts").header("Authorization", bearer(buyer))).andExpect(jsonPath("$[0].matches").value(2));

        mockMvc.perform(delete("/api/alerts/" + id).header("Authorization", bearer(seller))).andExpect(status().isBadRequest());
        mockMvc.perform(delete("/api/alerts/" + id).header("Authorization", bearer(buyer))).andExpect(status().isNoContent());
    }

    @Test
    void pricesTypedInAnotherCurrencyAreComparedInLei() throws Exception {
        when(exchangeRateService.convert(any(BigDecimal.class), anyString(), eq("RON")))
                .thenAnswer(call -> Optional.of(call.<BigDecimal>getArgument(0).multiply(BigDecimal.valueOf(5))));
        User buyer = createUser("turist");
        User seller = createUser("vanzator");
        post("/api/alerts", buyer, "{\"filters\": {\"q\": \"" + word + "\", \"max\": \"100\", \"cur\": \"EUR\"}}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Cautare salvata"));
        createItem(seller, "{\"name\": \"Ceas " + word + "\", \"startPrice\": 600, \"category\": \"DIVERSE\"}"); // 120 EUR
        createItem(seller, "{\"name\": \"Lampa " + word + "\", \"startPrice\": 400, \"category\": \"DIVERSE\"}"); // 80 EUR
        mockMvc.perform(get("/api/notifications").header("Authorization", bearer(buyer)))
                .andExpect(jsonPath("$.items", hasSize(1)))
                .andExpect(jsonPath("$.items[0].message", containsString("Lampa " + word)));
    }

    @Test
    void atMostTenSavedSearches() throws Exception {
        User user = createUser("colectionar");
        for (int i = 0; i < 10; i++) {
            post("/api/alerts", user, "{\"filters\": {\"q\": \"ceas " + i + "\"}}").andExpect(status().isOk());
        }
        post("/api/alerts", user, "{\"filters\": {\"q\": \"inca unul\"}}").andExpect(status().isBadRequest());
    }

    private void createPhone(User seller, String memory, int price, Integer buyNow) throws Exception {
        createItem(seller, "{\"name\": \"Telefon " + word + "\", \"startPrice\": " + price
                + (buyNow == null ? "" : ", \"buyNowPrice\": " + buyNow)
                + ", \"category\": \"TELEFOANE_GADGETURI\", \"subcategoryId\": " + subcategoryId()
                + ", \"attributes\": {\"memorie\": \"" + memory + "\"}}");
    }

    private Integer subcategoryId() throws Exception {
        String tree = mockMvc.perform(get("/api/categories/tree")).andReturn().getResponse().getContentAsString();
        java.util.List<Integer> ids = JsonPath.read(tree, "$..[?(@.slug == '" + PHONES + "')].id");
        return ids.getFirst();
    }

    private void createItem(User seller, String json) throws Exception {
        post("/api/items", seller, json.replaceFirst("\\{", "{\"description\": \"Test\", \"durationInMinutes\": 60, "))
                .andExpect(status().isOk());
    }

    private ResultActions post(String url, User user, String json) throws Exception {
        return mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(url)
                .header("Authorization", bearer(user)).contentType(MediaType.APPLICATION_JSON).content(json));
    }

    private String bearer(User user) {
        return "Bearer " + jwtService.generateToken(user.getUsername());
    }

    private User createUser(String prefix) {
        User user = new User();
        user.setUsername(prefix + "_" + UUID.randomUUID().toString().substring(0, 8));
        user.setEmail(user.getUsername() + "@test.ro");
        user.setPassword("x");
        return userRepository.save(user);
    }
}
