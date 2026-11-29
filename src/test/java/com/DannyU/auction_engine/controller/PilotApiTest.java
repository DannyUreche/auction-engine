package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.JwtService;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Pilot feedback (public, rate-limited, only the browser family stored) and the admin pilot dashboard
@SpringBootTest(properties = "app.admin-usernames=" + PilotApiTest.ADMIN)
@AutoConfigureMockMvc
@Transactional
class PilotApiTest {

    static final String ADMIN = "admin_test_pilot";
    static final String CHROME_ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private EntityManager entityManager;

    private User user(String name) {
        User user = new User();
        user.setUsername(name);
        user.setEmail(name + "@test.ro");
        user.setPassword("x");
        return userRepository.save(user);
    }

    private String bearer(String username) {
        return "Bearer " + jwtService.generateToken(username);
    }

    @Test
    void feedbackIsStoredAndShownInThePilotDashboard() throws Exception {
        user(ADMIN);
        String tester = "pilot_" + UUID.randomUUID().toString().substring(0, 8);
        user(tester);

        mockMvc.perform(post("/api/feedback").contentType(MediaType.APPLICATION_JSON).header("User-Agent", CHROME_ANDROID)
                        .content("{\"kind\":\"BUG\",\"rating\":4,\"message\":\"Butonul nu se vede pe telefon\",\"path\":\"/items/3\"}"))
                .andExpect(status().isNoContent());
        mockMvc.perform(post("/api/feedback").contentType(MediaType.APPLICATION_JSON).header("Authorization", bearer(tester))
                        .content("{\"kind\":\"idea\",\"message\":\"Ar fi util un filtru dupa oras\",\"path\":\"/\"}"))
                .andExpect(status().isNoContent());
        // Invalid input
        mockMvc.perform(post("/api/feedback").contentType(MediaType.APPLICATION_JSON).content("{\"message\":\"x\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.eroare").exists());
        mockMvc.perform(post("/api/feedback").contentType(MediaType.APPLICATION_JSON).content("{\"message\":\"Merge bine\",\"rating\":9}"))
                .andExpect(status().isBadRequest());

        // Only the browser family is kept, not the full user agent
        Object browser = entityManager.createNativeQuery("SELECT browser FROM feedback WHERE path = '/items/3' ORDER BY id DESC LIMIT 1").getSingleResult();
        assertThat(browser).isEqualTo("Chrome / Android");

        // Dashboard: only for admins
        mockMvc.perform(get("/api/admin/pilot")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/api/admin/pilot").header("Authorization", bearer(tester))).andExpect(status().isForbidden());
        mockMvc.perform(post("/api/admin/pilot/start").header("Authorization", bearer(ADMIN)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"start\":\"" + LocalDate.now().plusDays(3) + "\"}"))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/admin/pilot/start").header("Authorization", bearer(ADMIN)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"start\":\"" + LocalDate.now().minusDays(2) + "\"}"))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/admin/pilot").header("Authorization", bearer(ADMIN)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.start").value(LocalDate.now().minusDays(2).toString()))
                .andExpect(jsonPath("$.days").value(3))
                .andExpect(jsonPath("$.daily.length()").value(3))
                .andExpect(jsonPath("$.funnel['Cont nou']").isNumber())
                .andExpect(jsonPath("$.feedbackByKind.BUG").isNumber())
                .andExpect(jsonPath("$.feedback[?(@.username == '" + tester + "')].kind").value("IDEA"));

        Integer id = ((Number) entityManager.createNativeQuery("SELECT id FROM feedback WHERE path = '/items/3' ORDER BY id DESC LIMIT 1")
                .getSingleResult()).intValue();
        mockMvc.perform(post("/api/admin/feedback/" + id + "/done").header("Authorization", bearer(ADMIN))).andExpect(status().isNoContent());
        assertThat(entityManager.createNativeQuery("SELECT status FROM feedback WHERE id = " + id).getSingleResult()).isEqualTo("DONE");
    }

    @Test
    void feedbackIsRateLimitedPerUser() throws Exception {
        String tester = "pilot_" + UUID.randomUUID().toString().substring(0, 8);
        user(tester);
        for (int i = 0; i < 5; i++) {
            mockMvc.perform(post("/api/feedback").contentType(MediaType.APPLICATION_JSON).header("Authorization", bearer(tester))
                    .content("{\"message\":\"Mesajul " + i + "\"}")).andExpect(status().isNoContent());
        }
        mockMvc.perform(post("/api/feedback").contentType(MediaType.APPLICATION_JSON).header("Authorization", bearer(tester))
                        .content("{\"message\":\"Inca unul\"}"))
                .andExpect(status().isBadRequest());
    }
}
