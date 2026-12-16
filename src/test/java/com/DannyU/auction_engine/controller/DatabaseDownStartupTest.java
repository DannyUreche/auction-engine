package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.config.DatabaseGateFilter;
import com.DannyU.auction_engine.service.DatabaseStartup;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// The app starts while the database can't be reached at all (Neon stops a free database that used up its month until
// the next one; a deploy must still go live): the pages and the health check work, the API answers 503 with the reason
// - also for a logged-in browser, which a 401 would log out - and the next try still finds nothing.
@SpringBootTest(properties = {"spring.datasource.url=jdbc:postgresql://127.0.0.1:1/nimic", "app.db.retry-millis=3600000"})
@AutoConfigureMockMvc
@DirtiesContext
class DatabaseDownStartupTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private DatabaseStartup startup;

    @Test
    void startsWithoutTheDatabaseAndAnswers503() throws Exception {
        assertThat(startup.ready()).isFalse();

        mockMvc.perform(get("/api/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("degraded"))
                .andExpect(jsonPath("$.database").value(false));

        mockMvc.perform(get("/api/items/search").param("q", "ceas"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(header().string("Retry-After", "60"))
                .andExpect(jsonPath("$.eroare").value(DatabaseGateFilter.MESSAGE));
        mockMvc.perform(post("/api/auth/login").contentType("application/json").content("{\"username\":\"x\",\"password\":\"y\"}"))
                .andExpect(status().isServiceUnavailable());
        mockMvc.perform(get("/api/users/me").header("Authorization", "Bearer abc"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.eroare").value(DatabaseGateFilter.MESSAGE));
        mockMvc.perform(get("/actuator/prometheus").header("Authorization", "Bearer abc"))
                .andExpect(status().isServiceUnavailable());

        // what lives in memory still answers, a token is then ignored (as for a visitor)
        mockMvc.perform(get("/api/fx").header("Authorization", "Bearer abc")).andExpect(status().isOk());
        mockMvc.perform(get("/api/status")).andExpect(status().isOk());

        // a shared item link still opens the app, without the preview tags
        mockMvc.perform(get("/items/5"))
                .andExpect(status().isOk())
                .andExpect(content().string(not(containsString("og:title"))));

        assertThat(startup.tryNow()).isFalse();
        assertThat(startup.ready()).isFalse();
    }
}
