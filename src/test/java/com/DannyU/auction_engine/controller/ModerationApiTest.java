package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.Report;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.ReportRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.JwtService;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// DSA: statements of reasons to the affected user, feedback to the reporter, appeals (also from a blocked account)
// and the public transparency report
@SpringBootTest(properties = "app.admin-usernames=" + ModerationApiTest.ADMIN)
@AutoConfigureMockMvc
@Transactional
class ModerationApiTest {

    static final String ADMIN = "admin_test_dsa";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private ItemRepository itemRepository;
    @Autowired
    private ReportRepository reportRepository;
    @Autowired
    private PasswordEncoder passwordEncoder;

    @Test
    void removalHasReasonsAndCanBeAppealed() throws Exception {
        User admin = user(ADMIN);
        User seller = user("dsa_v");
        User reporter = user("dsa_r");
        Item item = item(seller);
        Report report = new Report();
        report.setItem(item);
        report.setReporter(reporter);
        report.setReason(Report.Reason.PROHIBITED);
        reportRepository.save(report);

        // No reason, no removal
        send(delete("/api/admin/items/" + item.getId()), admin, "{}").andExpect(jsonPath("$.eroare", containsString("motivul")));
        send(delete("/api/admin/items/" + item.getId()), admin, "{\"ground\": \"PROHIBITED\", \"explanation\": \"Armele nu pot fi vandute pe platforma.\"}")
                .andExpect(status().isNoContent());

        // The seller got the statement of reasons, the reporter the outcome
        mockMvc.perform(get("/api/notifications").header("Authorization", bearer(seller)))
                .andExpect(jsonPath("$.items[0].type").value("MODERATION"))
                .andExpect(jsonPath("$.items[0].message", containsString("Armele nu pot fi vandute")));
        mockMvc.perform(get("/api/notifications").header("Authorization", bearer(reporter)))
                .andExpect(jsonPath("$.items[0].message", containsString("anuntul a fost eliminat")));

        String mine = mockMvc.perform(get("/api/users/me/moderation").header("Authorization", bearer(seller)))
                .andExpect(jsonPath("$[0].action").value("ITEM_REMOVED"))
                .andExpect(jsonPath("$[0].reportsHandled").value(1))
                .andReturn().getResponse().getContentAsString();
        Integer decisionId = JsonPath.read(mine, "$[0].id");

        send(post("/api/moderation/" + decisionId + "/appeal"), seller, "{\"text\": \"scurt\"}").andExpect(status().isBadRequest());
        send(post("/api/moderation/" + decisionId + "/appeal"), reporter, "{\"text\": \"Nu e decizia mea, dar incerc totusi sa o contest.\"}")
                .andExpect(status().isBadRequest());
        send(post("/api/moderation/" + decisionId + "/appeal"), seller, "{\"text\": \"Era o replica decorativa, fara mecanism de tragere.\"}")
                .andExpect(jsonPath("$.appealStatus").value("PENDING"));
        send(post("/api/moderation/" + decisionId + "/appeal"), seller, "{\"text\": \"Mai incerc o data, poate merge acum.\"}")
                .andExpect(jsonPath("$.eroare").value("Ai contestat deja aceasta decizie."));

        mockMvc.perform(get("/api/admin/appeals").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$[*].id", hasItem(decisionId)));
        send(post("/api/admin/appeals/" + decisionId), admin, "{\"reverse\": false, \"reply\": \"Si replicile de arme sunt interzise.\"}")
                .andExpect(jsonPath("$.appealStatus").value("UPHELD"));

        mockMvc.perform(get("/api/transparency"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.decisionsByAction.ITEM_REMOVED").isNumber())
                .andExpect(jsonPath("$.appealsUpheld").isNumber());
    }

    @Test
    void aBlockedAccountAppealsWithItsPassword() throws Exception {
        User admin = user(ADMIN);
        User seller = user("dsa_b");
        send(post("/api/admin/users/" + seller.getId() + "/block"), admin, "{\"ground\": \"FRAUD\", \"explanation\": \"Cerea plata in afara platformei.\"}")
                .andExpect(status().isNoContent());
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\": \"" + seller.getUsername() + "\", \"password\": \"parola123\"}"))
                .andExpect(jsonPath("$.eroare", containsString("Poti contesta")));

        String body = "{\"username\": \"%s\", \"password\": \"%s\", \"text\": \"Am cerut doar un avans, nu stiam ca e interzis.\"}";
        send(post("/api/auth/appeal"), null, body.formatted(seller.getUsername(), "gresita")).andExpect(status().isBadRequest());
        String appeal = send(post("/api/auth/appeal"), null, body.formatted(seller.getUsername(), "parola123"))
                .andExpect(jsonPath("$.appealStatus").value("PENDING"))
                .andReturn().getResponse().getContentAsString();

        // Reversed: the account works again
        send(post("/api/admin/appeals/" + JsonPath.read(appeal, "$.id")), admin, "{\"reverse\": true, \"reply\": \"Prima abatere, contul e deblocat.\"}")
                .andExpect(jsonPath("$.appealStatus").value("REVERSED"));
        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\": \"" + seller.getUsername() + "\", \"password\": \"parola123\"}"))
                .andExpect(jsonPath("$.token").isNotEmpty());
    }

    private ResultActions send(MockHttpServletRequestBuilder request, User user, String body) throws Exception {
        if (user != null) {
            request.header("Authorization", bearer(user));
        }
        return mockMvc.perform(request.contentType(MediaType.APPLICATION_JSON).content(body));
    }

    private String bearer(User user) {
        return "Bearer " + jwtService.generateToken(user.getUsername());
    }

    private User user(String prefix) {
        User user = new User();
        user.setUsername(prefix.equals(ADMIN) ? ADMIN : prefix + "_" + UUID.randomUUID().toString().substring(0, 8));
        user.setEmail(user.getUsername() + "@test.ro");
        user.setPassword(passwordEncoder.encode("parola123"));
        return userRepository.save(user);
    }

    private Item item(User seller) {
        Item item = new Item();
        item.setName("Pistol de colectie");
        item.setStartPrice(new BigDecimal("100"));
        item.setCurrentPrice(new BigDecimal("100"));
        item.setSeller(seller);
        item.setEndTime(LocalDateTime.now().plusDays(1));
        return itemRepository.save(item);
    }
}
