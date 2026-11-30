package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.Totp;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Hardening from the security review: brute-force limits that don't trust the client's IP, one-time 2FA codes at
// login, usernames and passwords validated, tokens that die with the password, private offers behind a login
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class SecurityHardeningApiTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PasswordEncoder passwordEncoder;

    @Test
    void tenWrongPasswordsLockTheAccountWhateverTheIp() throws Exception {
        User user = user(false);
        for (int i = 0; i < 10; i++) {
            // a different made-up X-Forwarded-For every time: the per-IP limit can't help here
            login(user.getUsername(), "gresita" + i, "10.0.0." + i).andExpect(status().isBadRequest());
        }
        login(user.getUsername(), "parola123", "10.0.1.1")
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.eroare").value(org.hamcrest.Matchers.containsString("Prea multe incercari")));
    }

    @Test
    void twoFactorCodesAreLimitedAndWorkOnceAtLogin() throws Exception {
        User user = user(true);
        String code = Totp.code(user.getTwoFactorSecret(), System.currentTimeMillis() / 1000 / 30);
        secondStep(ticket(user), code).andExpect(status().isOk());
        // the same code can't log in a second time
        secondStep(ticket(user), code).andExpect(status().isBadRequest());

        User other = user(true);
        for (int i = 0; i < 5; i++) {
            secondStep(ticket(other), "00000" + i).andExpect(status().isBadRequest());
        }
        String valid = Totp.code(other.getTwoFactorSecret(), System.currentTimeMillis() / 1000 / 30);
        secondStep(ticket(other), valid).andExpect(status().isTooManyRequests());
    }

    @Test
    void usernamesAndPasswordsAreValidated() throws Exception {
        User existing = user(false);
        register("sters_" + (int) (Math.random() * 100000), "parola123").andExpect(status().isBadRequest());
        register("anonymousUser", "parola123").andExpect(status().isBadRequest());
        register("ana pop", "parola123").andExpect(status().isBadRequest());
        register("<script>", "parola123").andExpect(status().isBadRequest());
        register(existing.getUsername().toUpperCase(), "parola123").andExpect(status().isBadRequest());
        register("lung_" + UUID.randomUUID().toString().substring(0, 6), "a".repeat(73)).andExpect(status().isBadRequest());
        register("bun_" + UUID.randomUUID().toString().substring(0, 6), "parola123").andExpect(status().isOk());
    }

    @Test
    void aNewPasswordEndsTheOldSessions() throws Exception {
        User user = user(false);
        String body = login(user.getUsername(), "parola123", "10.1.0.1").andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String token = JsonPath.read(body, "$.token");
        mockMvc.perform(get("/api/users/me").header("Authorization", "Bearer " + token)).andExpect(status().isOk());

        user.setPassword(passwordEncoder.encode("altaParola1"));
        userRepository.saveAndFlush(user);
        mockMvc.perform(get("/api/users/me").header("Authorization", "Bearer " + token)).andExpect(status().isUnauthorized());
    }

    @Test
    void privateOffersNeedALogin() throws Exception {
        mockMvc.perform(get("/api/items/1/offers")).andExpect(status().isUnauthorized());
    }

    // ---------- Helpers ----------

    private User user(boolean twoFactor) {
        User user = new User();
        user.setUsername("sec_" + UUID.randomUUID().toString().substring(0, 8));
        user.setEmail(user.getUsername() + "@test.ro");
        user.setPassword(passwordEncoder.encode("parola123"));
        if (twoFactor) {
            user.setTwoFactorSecret(Totp.newSecret());
            user.setTwoFactorEnabled(true);
        }
        return userRepository.save(user);
    }

    private ResultActions login(String username, String password, String ip) throws Exception {
        return mockMvc.perform(post("/api/auth/login").header("X-Forwarded-For", ip).contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\": \"" + username + "\", \"password\": \"" + password + "\"}"));
    }

    private String ticket(User user) throws Exception {
        String body = login(user.getUsername(), "parola123", "10.2.0.1").andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return JsonPath.read(body, "$.twoFactorTicket");
    }

    private ResultActions secondStep(String ticket, String code) throws Exception {
        return mockMvc.perform(post("/api/auth/login/2fa").contentType(MediaType.APPLICATION_JSON)
                .content("{\"ticket\": \"" + ticket + "\", \"code\": \"" + code + "\"}"));
    }

    private ResultActions register(String username, String password) throws Exception {
        return mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\": \"" + username + "\", \"email\": \"" + UUID.randomUUID().toString().substring(0, 8)
                        + "@test.ro\", \"password\": \"" + password + "\"}"));
    }
}
