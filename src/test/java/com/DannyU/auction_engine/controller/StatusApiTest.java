package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.JwtService;
import com.DannyU.auction_engine.service.StatusService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Status page data from the per-minute checks, and the actuator endpoints locked down
@SpringBootTest(properties = "app.admin-usernames=" + StatusApiTest.ADMIN)
@AutoConfigureMockMvc
@Transactional
class StatusApiTest {

    static final String ADMIN = "admin_test_status";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private StatusService statusService;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private UserRepository userRepository;

    @Test
    void statusComesFromTheChecks() throws Exception {
        statusService.record();
        mockMvc.perform(get("/api/health"));
        statusService.record();

        mockMvc.perform(get("/api/status"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value(org.hamcrest.Matchers.oneOf("OK", "DEGRADED")))
                .andExpect(jsonPath("$.components.length()").value(3))
                .andExpect(jsonPath("$.components[1].ok").value(true))
                .andExpect(jsonPath("$.hours.length()").value(24))
                .andExpect(jsonPath("$.days.length()").value(7));
    }

    @Test
    void onlyHealthIsPublicAndMetricsAreForAdmins() throws Exception {
        User admin = new User();
        admin.setUsername(ADMIN);
        admin.setEmail(ADMIN + "@test.ro");
        admin.setPassword("x");
        userRepository.save(admin);
        User user = new User();
        user.setUsername("status_" + UUID.randomUUID().toString().substring(0, 8));
        user.setEmail(user.getUsername() + "@test.ro");
        user.setPassword("x");
        userRepository.save(user);

        mockMvc.perform(get("/actuator/health")).andExpect(status().isOk());
        mockMvc.perform(get("/actuator/prometheus")).andExpect(status().isUnauthorized());
        mockMvc.perform(get("/actuator/prometheus").header("Authorization", "Bearer " + jwtService.generateToken(user.getUsername())))
                .andExpect(status().isForbidden());
        mockMvc.perform(get("/actuator/prometheus").header("Authorization", "Bearer " + jwtService.generateToken(ADMIN)))
                .andExpect(status().isOk())
                .andExpect(content().string(containsString("jvm_memory_used_bytes")));
        mockMvc.perform(get("/actuator/env").header("Authorization", "Bearer " + jwtService.generateToken(ADMIN)))
                .andExpect(status().isForbidden());
    }
}
