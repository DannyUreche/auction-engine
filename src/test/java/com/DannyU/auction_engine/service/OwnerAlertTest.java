package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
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
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// The admins get an email about every real purchase; demo accounts don't count
@SpringBootTest(properties = "app.admin-usernames=" + OwnerAlertTest.OWNER)
@AutoConfigureMockMvc
@Transactional
@RecordApplicationEvents
class OwnerAlertTest {

    static final String OWNER = "owner_alert_test";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private ItemRepository itemRepository;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private AdminAccess adminAccess;
    @Autowired
    private ApplicationEvents events;

    @Test
    void aRealPurchaseIsAnnouncedToTheAdmins() throws Exception {
        User seller = user("vand_" + suffix(), "@test.ro");
        User buyer = user("cump_" + suffix(), "@test.ro");
        Item item = item(seller);
        mockMvc.perform(post("/api/items/" + item.getId() + "/buy-now").header("Authorization", "Bearer " + jwtService.generateToken(buyer.getUsername())))
                .andExpect(status().isOk());

        assertThat(events.stream(OwnerAlertService.Purchase.class)).singleElement().satisfies(purchase -> {
            assertThat(purchase.buyer()).isEqualTo(buyer.getUsername());
            assertThat(purchase.seller()).isEqualTo(seller.getUsername());
            assertThat(purchase.amount()).isEqualByComparingTo("250");
        });
    }

    @Test
    void demoPurchasesAreNotAnnounced() throws Exception {
        User seller = user("demo_v" + suffix(), "@demo.licitatii.live");
        User buyer = user("cump_" + suffix(), "@test.ro");
        Item item = item(seller);
        mockMvc.perform(post("/api/items/" + item.getId() + "/buy-now").header("Authorization", "Bearer " + jwtService.generateToken(buyer.getUsername())))
                .andExpect(status().isOk());
        assertThat(events.stream(OwnerAlertService.Purchase.class)).isEmpty();
    }

    @Test
    void theEmailGoesToTheAdminAccount() {
        User owner = user(OWNER, "@test.ro");
        EmailService email = Mockito.mock(EmailService.class);
        Mockito.when(email.link(anyString())).thenReturn("https://site/items/7");
        // called directly (no @Async proxy), so it runs in this test's transaction and sees the new admin account
        new OwnerAlertService(adminAccess, userRepository, email, itemRepository)
                .onPurchase(new OwnerAlertService.Purchase(3, 7, "Ceas vechi", "ana", "mihai", new BigDecimal("250.00")));
        verify(email).send(eq(owner.getEmail()), contains("Vanzare noua: Ceas vechi"),
                argThat(letter -> letter.text().contains("ana a cumparat \"Ceas vechi\" de la mihai") && letter.text().contains("Total: 250,00 RON")));
    }

    // Money leaving escrow is announced too: the buyer confirms the delivery, the seller is paid
    @Test
    void aConfirmedDeliveryIsAnnounced() throws Exception {
        User seller = user("vand_" + suffix(), "@test.ro");
        User buyer = user("cump_" + suffix(), "@test.ro");
        Item item = item(seller);
        String token = "Bearer " + jwtService.generateToken(buyer.getUsername());
        mockMvc.perform(post("/api/items/" + item.getId() + "/buy-now").header("Authorization", token)).andExpect(status().isOk());
        Integer orderId = events.stream(OwnerAlertService.Purchase.class).findFirst().orElseThrow().orderId();
        mockMvc.perform(post("/api/orders/" + orderId + "/confirm").header("Authorization", token)).andExpect(status().isOk());
        assertThat(events.stream(OwnerAlertService.OrderUpdate.class)).singleElement().satisfies(update -> {
            assertThat(update.kind()).isEqualTo(OwnerAlertService.OrderUpdate.Kind.COMPLETED);
            assertThat(update.seller()).isEqualTo(seller.getUsername());
            assertThat(update.amount()).isEqualByComparingTo("250");
        });
    }

    // ---------- Helpers ----------

    private static String suffix() {
        return UUID.randomUUID().toString().substring(0, 6);
    }

    private User user(String username, String domain) {
        User user = new User();
        user.setUsername(username);
        user.setEmail(username + domain);
        user.setPassword("parola-test");
        return userRepository.save(user);
    }

    private Item item(User seller) {
        Item item = new Item();
        item.setName("Ceas de test");
        item.setStartPrice(new BigDecimal("100.00"));
        item.setCurrentPrice(new BigDecimal("100.00"));
        item.setBuyNowPrice(new BigDecimal("250.00"));
        item.setEndTime(LocalDateTime.now().plusDays(1));
        item.setSeller(seller);
        return itemRepository.save(item);
    }
}
