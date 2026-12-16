package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.DatabaseStartup;
import com.DannyU.auction_engine.service.JwtService;
import com.DannyU.auction_engine.service.PushNotificationService;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// The app started as if the database were down (Hibernate built without reading it, the migrations held back) and the
// database answers later: the next try migrates, runs the startup work and opens the API, and Hibernate, started
// without the database's metadata, still writes and reads listings, bids (with their hash chain) and photos.
@SpringBootTest(properties = {"app.db.assume-down-at-start=true", "app.db.retry-millis=3600000"})
@AutoConfigureMockMvc
@Transactional
@DirtiesContext
class DeferredDatabaseStartupTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private DatabaseStartup startup;
    @Autowired
    private PushNotificationService pushNotificationService;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private UserRepository userRepository;

    @Test
    void opensTheApiOnceTheDatabaseAnswers() throws Exception {
        mockMvc.perform(get("/api/categories/tree")).andExpect(status().isServiceUnavailable());
        mockMvc.perform(get("/api/health")).andExpect(jsonPath("$.database").value(false));
        assertThat(pushNotificationService.publicKey()).isNull();

        assertThat(startup.tryNow()).isTrue();

        // the startup work ran: the push keys are loaded and the API answers
        assertThat(pushNotificationService.publicKey()).isNotBlank();
        mockMvc.perform(get("/api/health"))
                .andExpect(jsonPath("$.status").value("ok"))
                .andExpect(jsonPath("$.database").value(true));
        mockMvc.perform(get("/api/categories/tree")).andExpect(status().isOk());
        mockMvc.perform(get("/api/push/public-key")).andExpect(status().isOk());

        User seller = createUser("amanat");
        User bidder = createUser("amanat");
        String item = mockMvc.perform(post("/api/items").header("Authorization", bearer(seller))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Ceas amanat de proba\",\"startPrice\":100}"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        int itemId = JsonPath.read(item, "$.id");

        mockMvc.perform(post("/api/bids").header("Authorization", bearer(bidder))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"itemId\":" + itemId + ",\"amount\":105}"))
                .andExpect(status().isOk());
        mockMvc.perform(get("/api/bids/" + itemId + "/verify"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.valid").value(true))
                .andExpect(jsonPath("$.length").value(1));

        String withPhoto = mockMvc.perform(multipart("/api/items/" + itemId + "/images")
                        .file(new MockMultipartFile("image", "poza.png", "image/png", pngBytes()))
                        .header("Authorization", bearer(seller)))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString();
        String imageUrl = JsonPath.read(withPhoto, "$.imageUrl");
        mockMvc.perform(get(imageUrl)).andExpect(status().isOk());

        mockMvc.perform(get("/api/items/search").param("q", "ceas amanat"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].id").value(itemId))
                .andExpect(jsonPath("$.items[0].currentPrice").value(105));
    }

    private User createUser(String prefix) {
        String name = prefix + "_" + UUID.randomUUID().toString().substring(0, 8);
        User user = new User();
        user.setUsername(name);
        user.setEmail(name + "@test.ro");
        user.setPassword("parola-test");
        return userRepository.save(user);
    }

    private String bearer(User user) {
        return "Bearer " + jwtService.generateToken(user.getUsername());
    }

    private static byte[] pngBytes() throws Exception {
        BufferedImage image = new BufferedImage(4, 4, BufferedImage.TYPE_INT_RGB);
        image.setRGB(0, 0, 0x4F46E5);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }
}
