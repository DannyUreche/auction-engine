package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;

// One buyer, two "buy now" clicks on two different listings at the same moment, money for only one of them: the fund
// check locks the buyer's row, so the second purchase sees the first one and is refused instead of taking the wallet
// below zero. Not @Transactional: every thread commits its own transaction, like real requests.
@SpringBootTest
class ConcurrentFundsTest {

    @Autowired
    private BidService bidService;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private ItemRepository itemRepository;
    @Autowired
    private JdbcTemplate jdbc;

    private final List<Integer> userIds = new ArrayList<>();
    private final List<Integer> itemIds = new ArrayList<>();

    @Test
    void twoPurchasesAtOnceCannotSpendTheSameMoneyTwice() throws Exception {
        User seller = user("vanzator_fonduri", "10000");
        User buyer = user("cumparator_fonduri", "10000");
        List<Item> items = List.of(item(seller, "Primul obiect"), item(seller, "Al doilea obiect"));

        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch start = new CountDownLatch(1);
        List<Future<Boolean>> results = new ArrayList<>();
        for (Item item : items) {
            results.add(pool.submit(() -> {
                start.await();
                try {
                    bidService.buyNow(item.getId(), buyer.getUsername());
                    return true;
                } catch (IllegalArgumentException e) {
                    return false;
                }
            }));
        }
        start.countDown();
        int bought = 0;
        for (Future<Boolean> result : results) {
            if (result.get(30, TimeUnit.SECONDS)) {
                bought++;
            }
        }
        pool.shutdown();

        assertThat(bought).isEqualTo(1);
        assertThat(userRepository.findById(buyer.getId()).orElseThrow().getBalance()).isEqualByComparingTo("1000");
    }

    @AfterEach
    void cleanUp() {
        for (Integer id : itemIds) {
            jdbc.update("DELETE FROM orders WHERE item_id = ?", id);
            jdbc.update("DELETE FROM bids WHERE item_id = ?", id);
            jdbc.update("DELETE FROM items WHERE id = ?", id);
        }
        for (Integer id : userIds) {
            jdbc.update("DELETE FROM users WHERE id = ?", id);
        }
    }

    private Item item(User seller, String name) {
        Item item = new Item();
        item.setName(name);
        item.setStartPrice(new BigDecimal("100"));
        item.setCurrentPrice(new BigDecimal("100"));
        item.setBuyNowPrice(new BigDecimal("9000"));
        item.setSeller(seller);
        item.setCategory(Category.DIVERSE);
        item.setEndTime(LocalDateTime.now().plusHours(1));
        item = itemRepository.save(item);
        itemIds.add(item.getId());
        return item;
    }

    private User user(String prefix, String balance) {
        User user = new User();
        user.setUsername(prefix + "_" + UUID.randomUUID().toString().substring(0, 8));
        user.setEmail(user.getUsername() + "@test.ro");
        user.setPassword("x");
        user.setBalance(new BigDecimal(balance));
        user = userRepository.save(user);
        userIds.add(user.getId());
        return user;
    }
}
