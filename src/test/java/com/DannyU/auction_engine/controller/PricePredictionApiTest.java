package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.Bid;
import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.BidRepository;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Final price forecast: similar sales grew 50% in their last hours, so a running auction at 200 RON with
// 2 hours left is expected to end around 300 RON
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class PricePredictionApiTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private ItemRepository itemRepository;
    @Autowired
    private BidRepository bidRepository;

    @Test
    void similarSalesGiveTheForecast() throws Exception {
        User seller = user("pred_v");
        User buyer = user("pred_c");
        String word = "Quorvex" + UUID.randomUUID().toString().replaceAll("[^a-z]", "").substring(0, 4);
        LocalDateTime now = LocalDateTime.now();
        for (int i = 0; i < 3; i++) {
            LocalDateTime end = now.minusDays(1 + i);
            Item sold = item(seller, "Gramofon " + word + " " + i, "300", end);
            sold.setActive(false);
            sold.setWinner(buyer);
            bid(sold, buyer, "200", end.minusHours(5));
            bid(sold, buyer, "300", end.minusMinutes(30));
        }
        Item running = item(seller, "Gramofon " + word + " de vanzare", "200", now.plusHours(2));

        mockMvc.perform(get("/api/items/" + running.getId() + "/price-prediction"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.basis").value("SIMILAR"))
                .andExpect(jsonPath("$.samples").value(3))
                .andExpect(jsonPath("$.expected").value(300))
                .andExpect(jsonPath("$.growthPercent").value(50));

        // No forecast for closed auctions or Dutch ones
        running.setActive(false);
        mockMvc.perform(get("/api/items/" + running.getId() + "/price-prediction")).andExpect(status().isNoContent());
    }

    private void bid(Item item, User bidder, String amount, LocalDateTime at) {
        Bid bid = new Bid();
        bid.setItem(item);
        bid.setBidder(bidder);
        bid.setAmount(new BigDecimal(amount));
        bid.setCreatedAt(at);
        bidRepository.save(bid);
    }

    private Item item(User seller, String name, String price, LocalDateTime end) {
        Item item = new Item();
        item.setName(name);
        item.setStartPrice(new BigDecimal("100"));
        item.setCurrentPrice(new BigDecimal(price));
        item.setSeller(seller);
        item.setCategory(Category.INSTRUMENTE_MUZICALE);
        item.setEndTime(end);
        return itemRepository.save(item);
    }

    private User user(String prefix) {
        User user = new User();
        user.setUsername(prefix + "_" + UUID.randomUUID().toString().substring(0, 8));
        user.setEmail(user.getUsername() + "@test.ro");
        user.setPassword("x");
        return userRepository.save(user);
    }
}
