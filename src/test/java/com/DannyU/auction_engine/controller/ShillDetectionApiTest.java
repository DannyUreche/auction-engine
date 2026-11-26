package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.Bid;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.BidRepository;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.JwtService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Shill bidding: a fresh account that only pushes one seller's prices and never wins is flagged; the honest
// buyer who keeps winning those auctions is not
@SpringBootTest(properties = "app.admin-usernames=" + ShillDetectionApiTest.ADMIN)
@AutoConfigureMockMvc
@Transactional
class ShillDetectionApiTest {

    static final String ADMIN = "admin_test_shill";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private ItemRepository itemRepository;
    @Autowired
    private BidRepository bidRepository;

    @Test
    void theShillIsFlaggedNotTheBuyer() throws Exception {
        User seller = user("shill_v");
        User shill = user("shill_x");
        User buyer = user("shill_c");
        buyer.setCreatedAt(LocalDateTime.now().minusYears(1));
        User admin = user(ADMIN, true);
        LocalDateTime start = LocalDateTime.now().minusDays(3);
        for (int i = 0; i < 3; i++) {
            Item item = new Item();
            item.setName("Obiect umflat " + i);
            item.setStartPrice(new BigDecimal("100"));
            item.setCurrentPrice(new BigDecimal("140"));
            item.setSeller(seller);
            item.setEndTime(start.plusHours(i * 10 + 5));
            item.setActive(false);
            item.setWinner(buyer);
            item = itemRepository.save(item);
            LocalDateTime t = start.plusHours(i * 10);
            bid(item, buyer, "110", t);
            bid(item, shill, "120", t.plusSeconds(40));   // pushes right after the real buyer
            bid(item, buyer, "130", t.plusMinutes(10));
            bid(item, shill, "135", t.plusMinutes(10).plusSeconds(30));
            bid(item, buyer, "140", t.plusMinutes(30));
        }

        mockMvc.perform(get("/api/admin/shill").header("Authorization", bearer(seller))).andExpect(status().isForbidden());
        mockMvc.perform(get("/api/admin/shill").header("Authorization", bearer(admin)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.bidder == '" + shill.getUsername() + "')].level").value(hasItem("HIGH")))
                .andExpect(jsonPath("$[?(@.bidder == '" + shill.getUsername() + "')].score").value(hasItem(90)))
                .andExpect(jsonPath("$[*].bidder").value(not(hasItem(buyer.getUsername()))));

        // Looked at and found fine: not flagged again
        mockMvc.perform(post("/api/admin/shill/dismiss").header("Authorization", bearer(admin)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"bidderId\": " + shill.getId() + ", \"sellerId\": " + seller.getId() + "}"))
                .andExpect(status().isNoContent());
        mockMvc.perform(get("/api/admin/shill").header("Authorization", bearer(admin)))
                .andExpect(jsonPath("$[*].bidder").value(not(hasItem(shill.getUsername()))));
    }

    private void bid(Item item, User bidder, String amount, LocalDateTime at) {
        Bid bid = new Bid();
        bid.setItem(item);
        bid.setBidder(bidder);
        bid.setAmount(new BigDecimal(amount));
        bid.setCreatedAt(at);
        bidRepository.save(bid);
    }

    private String bearer(User user) {
        return "Bearer " + jwtService.generateToken(user.getUsername());
    }

    private User user(String prefix) {
        return user(prefix + "_" + UUID.randomUUID().toString().substring(0, 8), true);
    }

    private User user(String username, boolean exact) {
        User user = new User();
        user.setUsername(username);
        user.setEmail(username + "@test.ro");
        user.setPassword("x");
        return userRepository.save(user);
    }
}
