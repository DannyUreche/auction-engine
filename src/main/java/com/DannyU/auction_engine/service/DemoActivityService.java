package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.AppSetting;
import com.DannyU.auction_engine.entity.AuctionType;
import com.DannyU.auction_engine.entity.AutoBid;
import com.DannyU.auction_engine.entity.Bid;
import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.ItemImage;
import com.DannyU.auction_engine.entity.Notification;
import com.DannyU.auction_engine.entity.PurchaseOrder;
import com.DannyU.auction_engine.entity.Question;
import com.DannyU.auction_engine.entity.Review;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.AppSettingRepository;
import com.DannyU.auction_engine.repository.AutoBidRepository;
import com.DannyU.auction_engine.repository.BidRepository;
import com.DannyU.auction_engine.repository.ItemImageRepository;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.PurchaseOrderRepository;
import com.DannyU.auction_engine.repository.QuestionRepository;
import com.DannyU.auction_engine.repository.ReviewRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Random;
import java.util.UUID;

// Demo activity on top of the demo catalog, so that no page is empty after "Genereaza date demo":
//   - for the admin who pressed the button: own listings (with bids, a question, a private offer, a campaign discount,
//     a scheduled start, a sale to ship), bids (leading, outbid, an auto-bid), won auctions in every order state,
//     chat, watchlist, followed sellers, a collection, a saved alert, views for "Pentru tine" and notifications;
//   - for everyone: a live show starting in two minutes and one tomorrow, answered questions, live room comments.
// Everything runs inside DemoDataService.generate's transaction, so service calls that could fail are checked first
// (an exception inside a @Transactional service would mark the whole generation for rollback). The admin's own
// listings, collection and alert are remembered in app_settings and removed by cleanup() with the demo data.
@Service
@RequiredArgsConstructor
public class DemoActivityService {

    static final String OWN_ITEMS = "demo_owner_items";
    static final String OWN_EXTRAS = "demo_owner_extras";

    private final UserRepository userRepository;
    private final ItemRepository itemRepository;
    private final BidRepository bidRepository;
    private final AutoBidRepository autoBidRepository;
    private final QuestionRepository questionRepository;
    private final ReviewRepository reviewRepository;
    private final ItemImageRepository itemImageRepository;
    private final PurchaseOrderRepository orderRepository;
    private final AppSettingRepository settingRepository;
    private final AuctionScheduler auctionScheduler;
    private final OrderService orderService;
    private final ChatService chatService;
    private final WatchlistService watchlistService;
    private final FollowService followService;
    private final CollectionService collectionService;
    private final AlertService alertService;
    private final CampaignService campaignService;
    private final OfferService offerService;
    private final LiveShowService liveShowService;
    private final com.DannyU.auction_engine.repository.LiveCommentRepository liveCommentRepository;
    private final WalletService walletService;
    private final InterestService interestService;
    private final NotificationService notificationService;
    private final AdminService adminService;
    private final com.DannyU.auction_engine.repository.ItemCollectionRepository collectionRepository;
    private final com.DannyU.auction_engine.repository.SavedAlertRepository alertRepository;

    private static final String[][] QUESTIONS = {
            {"Mai aveti factura sau certificatul de garantie?", "Da, factura e inclusa in pachet."},
            {"Se poate ridica personal din oras?", "Sigur, scrieti-mi dupa licitatie si stabilim."},
            {"Are zgarieturi sau urme de folosire?", "Doar urme fine de folosire, se vad in a treia poza."},
            {"Livrati si in alt judet?", "Da, trimit cu Sameday sau FAN Courier."},
            {"Este original?", "Da, l-am cumparat din magazinul oficial."},
            {"Ati accepta schimb?", "Prefer vanzarea, multumesc!"},
    };
    private static final String[] COMMENTS = {"Merge pretul!", "Cine mai liciteaza? :)", "Arata superb in poze", "Ultimele minute!",
            "Am pus si eu o oferta", "Pacat ca nu am vazut-o mai devreme"};

    // ---------- Everyone ----------

    public void everywhere(List<User> demoUsers, Random random) {
        LocalDateTime now = LocalDateTime.now();
        List<Item> active = demoActive(demoUsers, now).stream().filter(item -> item.getLiveShow() == null).toList();

        // Answered questions on popular listings
        List<Item> withBids = active.stream().filter(item -> item.getCurrentPrice().compareTo(item.getStartPrice()) > 0).toList();
        for (int i = 0; i < Math.min(QUESTIONS.length, withBids.size()); i++) {
            Item item = withBids.get(i * Math.max(1, withBids.size() / QUESTIONS.length));
            User author = otherThan(demoUsers, item.getSeller(), random);
            question(item, author, QUESTIONS[i][0], QUESTIONS[i][1], now.minusHours(2 + i));
        }

        // A few messages in the live room of the busiest auctions (one per user: the room limits the pace)
        List<User> talkers = new ArrayList<>(demoUsers);
        Collections.shuffle(talkers, random);
        List<Item> busy = withBids.stream().sorted(Comparator.comparing(Item::getCurrentPrice).reversed()).limit(3).toList();
        for (int i = 0; i < talkers.size() && !busy.isEmpty(); i++) {
            Item item = busy.get(i % busy.size());
            if (!talkers.get(i).getId().equals(item.getSeller().getId())) {
                // written directly: the room's per-user pace limit would refuse a second generation within seconds
                com.DannyU.auction_engine.entity.LiveComment comment = new com.DannyU.auction_engine.entity.LiveComment();
                comment.setItem(item);
                comment.setAuthor(talkers.get(i));
                comment.setText(COMMENTS[i % COMMENTS.length]);
                comment.setCreatedAt(LocalDateTime.now().minusMinutes(talkers.size() - i));
                liveCommentRepository.save(comment);
            }
        }

        // Two live shows with lots of their own (a show needs listings without bids, which the random demo bids
        // can't guarantee): one starts in two minutes, one tomorrow evening
        liveShow(demoUsers.get(0), "Seara colectionarilor", now.plusMinutes(2), 4, random, new Object[][]{
                {"Ceas de buzunar argintat, 1920", "Mecanism elvetian, capac gravat, merge perfect.", Category.IMBRACAMINTE_INCALTAMINTE, 350, 700, DemoImagePainter.Shape.WATCH, 0x94a3b8},
                {"Vaza Murano albastra", "Sticla suflata manual, 32 cm, fara ciobituri.", Category.MOBILA_INTERIOR, 280, 600, DemoImagePainter.Shape.VASE, 0x2563eb},
                {"Moneda 100 lei 1932, argint", "Stare foarte buna, patina naturala.", Category.TURISM_DIVERTISMENT, 150, 320, DemoImagePainter.Shape.COIN, 0xd1d5db}});
        liveShow(demoUsers.get(1), "Gadgeturi la pret de pornire", now.toLocalDate().plusDays(1).atTime(17, 0), 3, random, new Object[][]{
                {"Drona DJI Mini 2", "Fly More Combo, 3 baterii, sub 249 g.", Category.AUDIO_VIDEO_FOTO, 900, 1700, DemoImagePainter.Shape.DRONE, 0x64748b},
                {"Boxa JBL Charge 5", "Bluetooth, rezistenta la apa, 20 de ore de baterie.", Category.AUDIO_VIDEO_FOTO, 300, 620, DemoImagePainter.Shape.SPEAKER, 0x0ea5e9},
                {"Nintendo Switch Lite", "Turcoaz, cu husa si 2 jocuri.", Category.AUDIO_VIDEO_FOTO, 500, 950, DemoImagePainter.Shape.GAMEPAD, 0x14b8a6}});
    }

    private void liveShow(User seller, String title, LocalDateTime start, int slotMinutes, Random random, Object[][] lots) {
        List<Integer> ids = new ArrayList<>();
        for (Object[] lot : lots) {
            ids.add(newItem(seller, (String) lot[0], (String) lot[1], (Category) lot[2], (Integer) lot[3], (Integer) lot[4], null,
                    (DemoImagePainter.Shape) lot[5], (Integer) lot[6], random).getId());
        }
        liveShowService.create(seller.getUsername(), title, start, slotMinutes, ids);
    }

    // ---------- The admin who generated the data ----------

    public void forUser(String username, List<User> demoUsers, Random random) {
        User me = userRepository.findByUsername(username).orElse(null);
        if (me == null || me.getUsername().startsWith(DemoDataService.PREFIX) || demoUsers.size() < 3) {
            return;
        }
        LocalDateTime now = LocalDateTime.now();
        List<Integer> ownItems = new ArrayList<>();
        List<String> extras = new ArrayList<>();

        sellerSide(me, demoUsers, random, now, ownItems);
        buyerSide(me, demoUsers, random, now, extras);
        extras(me, demoUsers, random, now, extras);

        save(OWN_ITEMS, ownItems.stream().map(String::valueOf).toList());
        save(OWN_EXTRAS, extras);
    }

    private void sellerSide(User me, List<User> demoUsers, Random random, LocalDateTime now, List<Integer> own) {
        // 1. A busy listing: bids from demo users, one answered and one open question
        Item headphones = newItem(me, "Casti Sony WH-1000XM4", "Anulare activa a zgomotului, 30 de ore de baterie. Cutie si cablu incluse.",
                Category.AUDIO_VIDEO_FOTO, 450, 900, now.plusDays(2), DemoImagePainter.Shape.HEADPHONES, 0x38bdf8, random);
        own.add(headphones.getId());
        backDatedBids(headphones, demoUsers, random, 5, now);
        question(headphones, demoUsers.get(1), "Bateria tine inca toata ziua?", "Da, cam 25 de ore cu anularea zgomotului pornita.", now.minusHours(5));
        Question open = question(headphones, demoUsers.get(2), "Le puteti trimite azi?", null, now.minusMinutes(40));
        notificationService.notify(me, Notification.Type.QUESTION, headphones,
                open.getAuthor().getUsername() + " a intrebat la \"" + headphones.getName() + "\": " + open.getText());

        // 2. In the running discount campaign, with a private offer waiting for an answer
        Item watch = newItem(me, "Ceas Casio G-Shock GA-2100", "Carcasa din carbon, rezistent la apa 200 m. Purtat de cateva ori.",
                Category.IMBRACAMINTE_INCALTAMINTE, 300, 650, now.plusDays(4), DemoImagePainter.Shape.WATCH, 0x0f172a, random);
        own.add(watch.getId());
        campaignService.campaigns().stream().filter(c -> c.state().equals("RUNNING") && watch.getEndTime().isAfter(c.startsAt()))
                .findFirst().ifPresent(c -> campaignService.enroll(me.getUsername(), c.id(), watch.getId(), Math.min(20, c.maxDiscount())));
        itemRepository.findById(watch.getId()).ifPresent(fresh -> {
            BigDecimal offer = fresh.getBuyNowPrice().multiply(BigDecimal.valueOf(0.8)).setScale(0, RoundingMode.DOWN);
            // demo users lead many auctions, so most of their money is reserved: take the richest one, topped up if needed
            User buyer = demoUsers.stream().max(Comparator.comparing(u -> walletService.availableFor(u, fresh))).orElseThrow();
            BigDecimal missing = offer.subtract(walletService.availableFor(buyer, fresh));
            if (missing.signum() > 0) {
                walletService.credit(buyer, missing.add(BigDecimal.valueOf(500)), "Credite de test pentru datele demo");
            }
            offerService.make(fresh.getId(), buyer.getUsername(), offer, "Buna! Ati accepta " + offer + " RON? Platesc imediat.");
        });

        // 3. A scheduled auction that starts later today
        Item bike = newItem(me, "Bicicleta pliabila Brompton", "Cadru din otel, 6 viteze, se pliaza in 20 de secunde. Revizie facuta luna trecuta.",
                Category.SPORT_SANATATE, 1500, 2600, null, DemoImagePainter.Shape.BIKE, 0xef4444, random);
        bike.setStartTime(now.plusHours(5));
        bike.setStartNotified(false);
        bike.setEndTime(bike.getStartTime().plusDays(3));
        itemRepository.save(bike);
        own.add(bike.getId());

        // 4. Sold a few hours ago: the buyer has paid into escrow, the seller (me) has to ship it
        Item books = newItem(me, "Colectia Harry Potter, 7 volume", "Editia Arthur, cartonata. Toate volumele in stare foarte buna.",
                Category.TURISM_DIVERTISMENT, 120, null, now.plusDays(1), DemoImagePainter.Shape.BOOK, 0x7c3aed, random);
        own.add(books.getId());
        backDatedBids(books, demoUsers, random, 5, now.minusHours(3));
        books.setEndTime(now.minusHours(3));
        itemRepository.save(books);
        auctionScheduler.closeAuction(books);
        if (books.getWinner() != null) {
            chatService.send(books.getId(), books.getWinner().getUsername(), "Buna! Cand puteti trimite cartile? Multumesc!");
        }
    }

    private void buyerSide(User me, List<User> demoUsers, Random random, LocalDateTime now, List<String> extras) {
        // The 20 cheapest open classic auctions with room below "buy now" (cheap, so the wallet covers them), shuffled.
        // No fixed price limit: the random demo bids and campaign discounts must not leave this list too short.
        List<Item> pool = new ArrayList<>(demoActive(demoUsers, now).stream()
                .filter(item -> item.getLiveShow() == null && item.getAuctionType() == AuctionType.ENGLISH && item.isStarted()
                        && item.getEndTime().isAfter(now.plusHours(3))
                        && (item.getBuyNowPrice() == null || item.getBuyNowPrice().compareTo(
                        item.getCurrentPrice().add(BidRules.increment(item.getCurrentPrice()).multiply(BigDecimal.TEN))) > 0))
                .sorted(Comparator.comparing(Item::getCurrentPrice))
                .limit(20)
                .toList());
        Collections.shuffle(pool, random);
        // Won auctions: money moves to escrow, so only while the wallet has room for them
        if (pool.size() < 8 || me.getBalance().compareTo(BigDecimal.valueOf(3000)) < 0) {
            return;
        }

        // Leading two auctions, one of them with an auto-bid that keeps defending the lead
        for (int i = 0; i < 2; i++) {
            Item item = pool.removeFirst();
            Bid bid = bid(item, me, BidRules.minimumNextBid(item.getCurrentPrice()), now.minusMinutes(1 + random.nextInt(3)));
            if (i == 0) {
                AutoBid auto = new AutoBid();
                auto.setItem(item);
                auto.setUser(me);
                auto.setMaxAmount(bid.getAmount().multiply(BigDecimal.valueOf(1.4)).setScale(0, RoundingMode.DOWN));
                autoBidRepository.save(auto);
            }
        }

        // Outbid on two auctions
        for (int i = 0; i < 2; i++) {
            Item item = pool.removeFirst();
            bid(item, me, BidRules.minimumNextBid(item.getCurrentPrice()), now.minusMinutes(6));
            User rival = otherThan(demoUsers, item.getSeller(), random);
            bid(item, rival, BidRules.minimumNextBid(item.getCurrentPrice()).add(BidRules.increment(item.getCurrentPrice())), now.minusMinutes(2));
            notificationService.notify(me, Notification.Type.OUTBID, item,
                    "Ai fost depasit la \"" + item.getName() + "\". Oferta curenta: " + item.getCurrentPrice() + " RON");
        }

        // Won three just now: one waiting for the seller, one shipped (confirm it), one finished with reviews
        for (int i = 0; i < 3; i++) {
            Item item = pool.removeFirst();
            // the demo bids run until now, so these auctions end just now (with my bid as the last one)
            LocalDateTime ended = now.minusSeconds(30);
            bid(item, me, BidRules.minimumNextBid(item.getCurrentPrice()), now.minusMinutes(1));
            item.setEndTime(ended);
            itemRepository.save(item);
            auctionScheduler.closeAuction(item);
            PurchaseOrder order = orderRepository.findByItem_Id(item.getId()).orElse(null);
            if (order == null) {
                continue;
            }
            String seller = item.getSeller().getUsername();
            if (i >= 1) {
                orderService.ship(order.getId(), seller, "Sameday", "SMD" + (100000000 + random.nextInt(899999999)));
                chatService.send(item.getId(), seller, "Am trimis coletul azi, AWB-ul e in comanda. Spor!");
            }
            if (i == 2) {
                orderService.confirm(order.getId(), me.getUsername());
                extras.add("refund:" + order.getId()); // the seller was paid: give the admin's money back on delete
                review(item, me, item.getSeller(), 5, "Impachetat foarte bine si exact ca in poze. Multumesc!", now);
                review(item, item.getSeller(), me, 5, "Cumparator serios, plata rapida. Recomand!", now);
            } else if (i == 0) {
                chatService.send(item.getId(), me.getUsername(), "Buna ziua! Il puteti trimite cu FAN Courier?");
            }
        }

        // Watching six active listings (any category, not only the cheap ones used above)
        List<Item> watchable = new ArrayList<>(demoActive(demoUsers, now).stream().filter(item -> item.getLiveShow() == null).toList());
        Collections.shuffle(watchable, random);
        watchable.stream().limit(6).forEach(item -> watchlistService.watch(item.getId(), me.getUsername()));
    }

    private void extras(User me, List<User> demoUsers, Random random, LocalDateTime now, List<String> extras) {
        // Follow three demo sellers
        demoUsers.stream().limit(3).forEach(seller -> followService.follow(me.getUsername(), seller.getUsername()));

        List<Item> active = demoActive(demoUsers, now);
        // A public collection with gift ideas
        if (collectionService.mine(me.getUsername()).size() < 19) {
            CollectionService.Summary list = collectionService.create(me.getUsername(), "Idei de cadouri de Craciun",
                    "Ce as vrea sa castig pana de sarbatori", true);
            extras.add("collection:" + list.id());
            active.stream().filter(item -> !item.getSeller().getId().equals(me.getId())).limit(5)
                    .forEach(item -> collectionService.addItem(list.id(), item.getId(), me.getUsername()));
        }
        // A saved search (checked first: the same search saved twice is refused)
        java.util.Map<String, String> watches = java.util.Map.of("q", "ceas", "cat", Category.IMBRACAMINTE_INCALTAMINTE.name(), "max", "3000");
        List<AlertService.SavedSearch> searches = alertService.list(me.getUsername());
        if (searches.size() < AlertService.MAX_ALERTS && searches.stream().noneMatch(saved -> saved.filters().equals(watches))) {
            extras.add("alert:" + alertService.create(me.getUsername(), "Ceasuri sub 3000 lei", watches, true).getId());
        }
        // Views in one category, so "Pentru tine" leans towards it
        Category favourite = Category.AUDIO_VIDEO_FOTO;
        active.stream().filter(item -> item.getCategory() == favourite && !item.getSeller().getId().equals(me.getId())).limit(8)
                .forEach(item -> interestService.recordView(me.getUsername(), item.getId(), true));
    }

    // ---------- Delete ----------

    // Removes what forUser created for the admin (the admin's money held in escrow goes back to them)
    public void cleanup() {
        for (String extra : load(OWN_EXTRAS)) {
            String[] parts = extra.split(":");
            Integer id = Integer.valueOf(parts[1]);
            switch (parts[0]) {
                case "collection" -> collectionRepositoryDelete(id);
                case "alert" -> alertDelete(id);
                case "refund" -> orderRepository.findById(id)
                        .filter(order -> order.getStatus() == PurchaseOrder.Status.COMPLETED)
                        .ifPresent(order -> walletService.refund(order, "datele demo au fost sterse"));
                default -> { }
            }
        }
        for (String id : load(OWN_ITEMS)) {
            Integer itemId = Integer.valueOf(id);
            if (itemRepository.existsById(itemId)) {
                adminService.deleteItem(itemId);
            }
        }
        settingRepository.deleteById(OWN_ITEMS);
        settingRepository.deleteById(OWN_EXTRAS);
    }

    // through the service: it removes the list's entries first (deleting only the list leaves managed entries behind)
    private void collectionRepositoryDelete(Integer id) {
        collectionRepository.findById(id).ifPresent(list -> collectionService.delete(id, list.getOwner().getUsername()));
    }

    private void alertDelete(Integer id) {
        alertRepository.findById(id).ifPresent(alertRepository::delete);
    }

    // ---------- Helpers ----------

    // Open listings of the core demo sellers (not the whole catalog: the large one has thousands)
    private List<Item> demoActive(List<User> demoUsers, LocalDateTime now) {
        return itemRepository.findBySeller_IdInAndActiveTrueOrderByEndTimeAsc(demoUsers.stream().map(User::getId).toList()).stream()
                .filter(item -> item.getEndTime().isAfter(now))
                .toList();
    }

    private Item newItem(User seller, String name, String description, Category category, int start, Integer buyNow, LocalDateTime end,
                         DemoImagePainter.Shape shape, int color, Random random) {
        Item item = new Item();
        item.setName(name);
        item.setDescription(description);
        item.setCategory(category);
        item.setStartPrice(BigDecimal.valueOf(start));
        item.setCurrentPrice(BigDecimal.valueOf(start));
        item.setBuyNowPrice(buyNow == null ? null : BigDecimal.valueOf(buyNow));
        item.setSeller(seller);
        item.setCounty(com.DannyU.auction_engine.entity.Counties.ALL.get(random.nextInt(com.DannyU.auction_engine.entity.Counties.ALL.size())));
        item.setEndTime(end == null ? LocalDateTime.now().plusDays(3) : end);
        for (int p = 0; p < 2; p++) {
            ItemImage image = new ItemImage();
            image.setFilename(UUID.randomUUID() + ".jpg");
            image.setContentType("image/jpeg");
            image.setData(DemoImagePainter.paint(shape, color, p, random));
            item.getImageFilenames().add(itemImageRepository.save(image).getFilename());
        }
        return itemRepository.save(item);
    }

    // Bids from demo users spread over the two days before `until`, below the "buy now" price
    private void backDatedBids(Item item, List<User> users, Random random, int count, LocalDateTime until) {
        LocalDateTime time = until.minusHours(40);
        User last = null;
        for (int b = 0; b < count; b++) {
            BigDecimal price = item.getCurrentPrice().add(BidRules.increment(item.getCurrentPrice()).multiply(BigDecimal.valueOf(1 + random.nextInt(4))));
            time = time.plusMinutes(30 + random.nextInt(400));
            if ((item.getBuyNowPrice() != null && price.compareTo(item.getBuyNowPrice()) >= 0) || time.isAfter(until)) {
                break;
            }
            User bidder;
            do {
                bidder = users.get(random.nextInt(users.size()));
            } while (bidder.getId().equals(item.getSeller().getId()) || (last != null && bidder.getId().equals(last.getId())));
            bid(item, bidder, price, time);
            last = bidder;
        }
        notificationService.notify(item.getSeller(), Notification.Type.NEW_BID, item,
                "Oferta noua la \"" + item.getName() + "\": " + item.getCurrentPrice() + " RON");
    }

    private Bid bid(Item item, User bidder, BigDecimal amount, LocalDateTime at) {
        Bid bid = new Bid();
        bid.setItem(item);
        bid.setBidder(bidder);
        bid.setAmount(amount);
        bid.setCreatedAt(at);
        bidRepository.save(bid);
        item.setCurrentPrice(amount);
        itemRepository.save(item);
        return bid;
    }

    private Question question(Item item, User author, String text, String answer, LocalDateTime at) {
        Question question = new Question();
        question.setItem(item);
        question.setAuthor(author);
        question.setText(text);
        question.setCreatedAt(at);
        if (answer != null) {
            question.setAnswer(answer);
            question.setAnsweredAt(at.plusMinutes(35));
        }
        return questionRepository.save(question);
    }

    private void review(Item item, User author, User target, int rating, String comment, LocalDateTime now) {
        Review review = new Review();
        review.setItem(item);
        review.setAuthor(author);
        review.setTarget(target);
        review.setRating((short) rating);
        review.setComment(comment);
        review.setCreatedAt(now.minusMinutes(10));
        reviewRepository.save(review);
    }

    private static User otherThan(List<User> users, User excluded, Random random) {
        User user;
        do {
            user = users.get(random.nextInt(users.size()));
        } while (user.getId().equals(excluded.getId()));
        return user;
    }

    private void save(String key, List<String> values) {
        AppSetting setting = new AppSetting();
        setting.setKey(key);
        setting.setValue(String.join(",", values));
        settingRepository.save(setting);
    }

    private List<String> load(String key) {
        return settingRepository.findById(key).map(AppSetting::getValue).filter(v -> !v.isBlank())
                .map(v -> Arrays.asList(v.split(","))).orElse(List.of());
    }
}
