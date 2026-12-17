package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.AuctionType;
import com.DannyU.auction_engine.entity.Bid;
import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.ItemImage;
import com.DannyU.auction_engine.entity.Subcategory;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.BidRepository;
import com.DannyU.auction_engine.repository.ItemImageRepository;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.ReviewRepository;
import com.DannyU.auction_engine.entity.Review;
import com.DannyU.auction_engine.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.awt.Color;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;
import java.util.UUID;

// Date demo pentru prezentari: utilizatori, obiecte cu poze generate, oferte cu istoric si cateva vanzari.
// Utilizatorii demo au username-ul "demo_..." si o parola aleatoare (nu se poate intra in contul lor).
@Service
@RequiredArgsConstructor
public class DemoDataService {

    public static final String PREFIX = "demo_";

    private final UserRepository userRepository;
    private final ItemRepository itemRepository;
    private final BidRepository bidRepository;
    private final ItemImageRepository itemImageRepository;
    private final PasswordEncoder passwordEncoder;
    private final ReviewRepository reviewRepository;
    private final CampaignService campaignService;
    private final DemoActivityService demoActivityService;
    private final OrderService orderService;
    private final TaxonomyService taxonomyService;
    private final com.DannyU.auction_engine.repository.SubcategoryRepository subcategoryRepository;
    private final AttributeService attributeService;
    private final jakarta.persistence.EntityManager entityManager;

    private record DemoItem(String name, String description, Category category, int startPrice, Integer buyNow,
                            Color from, Color to, DemoImagePainter.Shape shape) {
    }

    // Demo listings are spread over every county
    private static final java.util.List<String> COUNTIES = com.DannyU.auction_engine.entity.Counties.ALL;

    private static final String[] USERS = {"ana", "mihai", "ioana", "radu", "elena", "vlad", "bianca"};

    private static final List<DemoItem> ITEMS = List.of(
            new DemoItem("Ceas Omega Seamaster 1968", "Mecanism automatic revizuit anul trecut, cutie originala. Tine perfect ora.",
                    Category.IMBRACAMINTE_INCALTAMINTE, 1200, 2600, new Color(0x0f172a), new Color(0xb45309), DemoImagePainter.Shape.WATCH),
            new DemoItem("Inel cu safir, aur 14k", "Safir natural de 1,2 carate, marimea 54. Certificat de autenticitate inclus.",
                    Category.IMBRACAMINTE_INCALTAMINTE, 800, null, new Color(0x1e3a8a), new Color(0x60a5fa), DemoImagePainter.Shape.RING),
            new DemoItem("Tablou in ulei - Peisaj din Bucovina", "Pictura originala pe panza, 60x80 cm, rama din lemn sculptat.",
                    Category.TURISM_DIVERTISMENT, 450, null, new Color(0x14532d), new Color(0xfbbf24), DemoImagePainter.Shape.PAINTING),
            new DemoItem("Colectie monede romanesti 1900-1947", "42 de monede in album, inclusiv 5 lei 1930 si 100 lei 1932.",
                    Category.TURISM_DIVERTISMENT, 300, 900, new Color(0x78350f), new Color(0xfde68a), DemoImagePainter.Shape.COIN),
            new DemoItem("iPhone 14 Pro 256GB", "Baterie 91%, fara zgarieturi, cu husa si incarcator. Liber de retea.",
                    Category.TELEFOANE_GADGETURI, 2500, 3800, new Color(0x312e81), new Color(0xa855f7), DemoImagePainter.Shape.PHONE),
            new DemoItem("PlayStation 5 + 2 controllere", "Varianta cu unitate optica, 3 jocuri incluse. Folosita foarte putin.",
                    Category.AUDIO_VIDEO_FOTO, 1500, null, new Color(0x0c4a6e), new Color(0x38bdf8), DemoImagePainter.Shape.GAMEPAD),
            new DemoItem("Aparat foto Canon AE-1 Program", "Film 35mm, obiectiv 50mm f/1.8. Testat, declanseaza la toate vitezele.",
                    Category.AUDIO_VIDEO_FOTO, 400, null, new Color(0x18181b), new Color(0x71717a), DemoImagePainter.Shape.CAMERA),
            new DemoItem("Geaca de piele vintage", "Piele naturala, marimea M, anii '80. Captuseala refacuta.",
                    Category.IMBRACAMINTE_INCALTAMINTE, 250, null, new Color(0x451a03), new Color(0xd97706), DemoImagePainter.Shape.SHIRT),
            new DemoItem("Geanta Michael Kors", "Model Jet Set, culoare bej, purtata de cateva ori. Cu factura.",
                    Category.IMBRACAMINTE_INCALTAMINTE, 350, 700, new Color(0x831843), new Color(0xf9a8d4), DemoImagePainter.Shape.BAG),
            new DemoItem("Set mobilier gradina din lemn masiv", "Masa + 6 scaune din salcam, tratate pentru exterior.",
                    Category.MOBILA_INTERIOR, 900, null, new Color(0x365314), new Color(0xa3e635), DemoImagePainter.Shape.CHAIR),
            new DemoItem("Lampa Art Deco din alama", "Abajur din sticla opalina, functionala, cablu nou.",
                    Category.MOBILA_INTERIOR, 200, null, new Color(0x713f12), new Color(0xfacc15), DemoImagePainter.Shape.LAMP),
            new DemoItem("Bicicleta de cursiera Peugeot 1985", "Cadru Reynolds 531, schimbator Shimano 600. Restaurata complet.",
                    Category.SPORT_SANATATE, 600, null, new Color(0x7f1d1d), new Color(0xf87171), DemoImagePainter.Shape.BIKE),
            new DemoItem("Placa snowboard Burton Custom 156", "Cu legaturi Burton Cartel, un sezon folosita.",
                    Category.SPORT_SANATATE, 450, 950, new Color(0x164e63), new Color(0x67e8f9), DemoImagePainter.Shape.SNOWBOARD),
            new DemoItem("Morometii - prima editie, 1955", "Marin Preda, ESPLA 1955. Stare foarte buna pentru varsta.",
                    Category.TURISM_DIVERTISMENT, 150, null, new Color(0x44403c), new Color(0xd6d3d1), DemoImagePainter.Shape.BOOK),
            new DemoItem("Colectie viniluri Phoenix", "Cantafabule, Mugur de fluier si Cei ce ne-au dat nume. Coperti originale.",
                    Category.TURISM_DIVERTISMENT, 220, null, new Color(0x1c1917), new Color(0xef4444), DemoImagePainter.Shape.VINYL),
            new DemoItem("Dacia 1300 restaurata", "An 1978, 62.000 km reali, motor refacut. Acte la zi, inmatriculata.",
                    Category.TRANSPORT, 15000, 22000, new Color(0x1e293b), new Color(0x22d3ee), DemoImagePainter.Shape.CAR));

    // Any demo data at all (the main set or only the large catalog): what the admin card shows
    public boolean anyExists() {
        return userRepository.existsByEmailEndingWith("@demo.licitatii.live");
    }

    public boolean exists() {
        return userRepository.findByUsername(PREFIX + USERS[0]).isPresent();
    }

    // `requester` = the admin who pressed the button: their account gets demo activity too (DemoActivityService)
    @Transactional
    public int generate(String requester) {
        if (exists()) {
            throw new IllegalArgumentException("Datele demo exista deja! Sterge-le inainte sa le generezi din nou.");
        }
        Random random = new Random();
        LocalDateTime now = LocalDateTime.now();

        List<User> users = new ArrayList<>();
        for (String name : USERS) {
            User user = new User();
            user.setUsername(PREFIX + name);
            user.setEmail(PREFIX + name + "@demo.licitatii.live");
            user.setPassword(passwordEncoder.encode(UUID.randomUUID().toString()));
            user.setCreatedAt(now.minusDays(10 + random.nextInt(60)));
            users.add(userRepository.save(user));
        }

        // Cat mai e pana la final; ultimele 3 obiecte din lista sunt deja vandute
        Duration[] remaining = {Duration.ofMinutes(4), Duration.ofMinutes(25), Duration.ofHours(2), Duration.ofHours(7),
                Duration.ofDays(1), Duration.ofDays(3)};
        for (int i = 0; i < ITEMS.size(); i++) {
            DemoItem demo = ITEMS.get(i);
            boolean sold = i % 5 == 4;
            User seller = users.get(i % users.size());

            Item item = new Item();
            item.setName(demo.name());
            item.setDescription(demo.description());
            item.setCategory(demo.category());
            item.setStartPrice(BigDecimal.valueOf(demo.startPrice()));
            item.setCurrentPrice(BigDecimal.valueOf(demo.startPrice()));
            item.setBuyNowPrice(demo.buyNow() == null ? null : BigDecimal.valueOf(demo.buyNow()));
            item.setSeller(seller);
            item.setCounty(COUNTIES.get(random.nextInt(COUNTIES.size())));
            item.setDelivery(com.DannyU.auction_engine.entity.Delivery.values()[random.nextInt(3)]);
            item.setEndTime(sold ? now.minusHours(1 + random.nextInt(20)) : now.plus(remaining[i % remaining.length]));
            int photos = 1 + random.nextInt(3);
            for (int p = 0; p < photos; p++) {
                item.getImageFilenames().add(saveImage(DemoImagePainter.paint(demo.shape(), demo.to().getRGB() & 0xffffff, p, random)));
            }
            itemRepository.save(item);

            // Oferte de la alti utilizatori, in ordine, de-a lungul ultimelor 2 zile
            int bidCount = sold ? 4 + random.nextInt(4) : random.nextInt(9);
            LocalDateTime time = now.minusHours(48);
            BigDecimal price = item.getStartPrice();
            User last = null;
            for (int b = 0; b < bidCount; b++) {
                User bidder;
                do {
                    bidder = users.get(random.nextInt(users.size()));
                } while (bidder.equals(seller) || bidder.equals(last));
                price = price.add(BidRules.increment(price).multiply(BigDecimal.valueOf(1 + random.nextInt(4))));
                if (item.getBuyNowPrice() != null && price.compareTo(item.getBuyNowPrice()) >= 0) {
                    break;
                }
                time = time.plusMinutes(30 + random.nextInt(sold ? 300 : 500));
                if (time.isAfter(sold ? item.getEndTime() : now)) {
                    break;
                }
                Bid bid = new Bid();
                bid.setItem(item);
                bid.setBidder(bidder);
                bid.setAmount(price);
                bid.setCreatedAt(time);
                bidRepository.save(bid);
                item.setCurrentPrice(price);
                last = bidder;
            }
            if (sold) {
                item.setActive(false);
                item.setWinner(last);
            }
            itemRepository.save(item);
            if (sold && last != null) {
                review(item, last, seller, 5, "Obiect exact ca in descriere, vanzator foarte amabil. Recomand!", now);
                review(item, seller, last, 4 + random.nextInt(2), "Plata rapida, comunicare excelenta.", now);
            }
        }
        int catalog = generateCatalog(users, random, now);
        campaignService.enrollDemo(itemRepository.findBySeller_IdInAndActiveTrueOrderByEndTimeAsc(users.stream().map(User::getId).toList()), random);
        demoActivityService.everywhere(users, random);
        if (requester != null) {
            demoActivityService.forUser(requester, users, random);
        }
        taxonomyService.backfill(); // last: these write with SQL, after everything else is flushed
        attributeService.backfill();
        return ITEMS.size() + catalog;
    }

    // 10 listings per category (DemoCatalog), all active: classic auctions with "buy now" and a bid history,
    // one Dutch auction and one scheduled auction per category
    private int generateCatalog(List<User> users, Random random, LocalDateTime now) {
        List<DemoCatalog.Listing> listings = DemoCatalog.LISTINGS;
        for (int i = 0; i < listings.size(); i++) {
            DemoCatalog.Listing demo = listings.get(i);
            User seller = users.get((i * 3 + 1) % users.size());
            BigDecimal start = BigDecimal.valueOf(demo.startPrice());

            Item item = new Item();
            item.setName(demo.name());
            item.setDescription(demo.description());
            item.setCategory(demo.category());
            item.setStartPrice(start);
            item.setCurrentPrice(start);
            item.setSeller(seller);
            item.setCounty(COUNTIES.get(random.nextInt(COUNTIES.size())));
            item.setDelivery(com.DannyU.auction_engine.entity.Delivery.values()[random.nextInt(3)]);
            switch (demo.kind()) {
                case ENGLISH -> {
                    item.setBuyNowPrice(BigDecimal.valueOf(demo.buyNowOrFloor()));
                    item.setEndTime(now.plusMinutes(90 + random.nextInt(7 * 24 * 60)));
                }
                case DUTCH -> {
                    // The price reaches the floor in about two days
                    BigDecimal floor = BigDecimal.valueOf(demo.buyNowOrFloor());
                    long drop = Math.max(1, Math.round((demo.startPrice() - demo.buyNowOrFloor()) / 2880.0));
                    item.setAuctionType(AuctionType.DUTCH);
                    item.setFloorPrice(floor);
                    item.setPriceDrop(BigDecimal.valueOf(drop));
                    item.setStartTime(now.minusMinutes(random.nextInt(240)));
                    item.setEndTime(item.getStartTime().plusDays(3));
                    item.setCurrentPrice(item.dutchPriceAt(now));
                }
                case SCHEDULED -> {
                    item.setBuyNowPrice(BigDecimal.valueOf(demo.buyNowOrFloor()));
                    item.setStartTime(now.plusHours(2 + random.nextInt(30)));
                    item.setStartNotified(false);
                    item.setEndTime(item.getStartTime().plusDays(3));
                }
            }
            int photos = 2 + random.nextInt(2);
            for (int p = 0; p < photos; p++) {
                item.getImageFilenames().add(saveImage(DemoImagePainter.paint(demo.shape(), demo.color(), p, random)));
            }
            itemRepository.save(item);

            if (demo.kind() == DemoCatalog.Kind.ENGLISH && i % 10 == 7) {
                // One listing per category already sold a few hours ago (data for "Cat valoreaza?")
                LocalDateTime ended = now.minusHours(3 + random.nextInt(48));
                item.setEndTime(ended);
                addBids(item, users, seller, random, ended, 4 + random.nextInt(4));
                bidRepository.findTopByItemIdOrderByAmountDesc(item.getId()).ifPresent(top -> {
                    item.setActive(false);
                    item.setWinner(top.getBidder());
                    itemRepository.save(item);
                });
            } else if (demo.kind() == DemoCatalog.Kind.ENGLISH) {
                addBids(item, users, seller, random, now, random.nextInt(7));
            }
        }
        return listings.size();
    }

    private static final String[] BULK_SELLERS = {"andrei", "bogdan", "carmen", "dana", "eugen", "florin", "gabriela", "horia", "ilinca",
            "ionut", "larisa", "marius", "nicoleta", "ovidiu", "paula", "radu_m", "sorina", "tudor", "valentina", "zoe"};

    // Large catalog for testing search and recommendations: `count` listings from DemoBulkCatalog by 20 extra demo sellers
    // (deleted together with the other demo data). The pictures come from a shared pool (one per shape and colour, kept
    // between calls), so 1000 listings take ~100 pictures instead of 3000 - the free database stays small. About 45% get
    // bids, 5% are sold. The admin page asks for BULK_BATCH listings per request: one transaction with 1000 listings,
    // their bids and pictures ran the free 512 MB instance out of memory (502).
    public static final int BULK_BATCH = 100;

    @Transactional
    public int generateBulk(int count, boolean photos) {
        if (count < 1 || count > 3000) {
            throw new IllegalArgumentException("Alege intre 1 si 3000 de produse.");
        }
        Random random = new Random();
        LocalDateTime now = LocalDateTime.now();
        List<User> sellers = bulkSellers(random, now);
        java.util.Map<String, String> pictures = new java.util.HashMap<>();
        List<Item> created = new ArrayList<>();
        List<DemoCatalog.Listing> listings = DemoBulkCatalog.generate(count, random.nextLong());
        for (int i = 0; i < listings.size(); i++) {
            DemoCatalog.Listing demo = listings.get(i);
            User seller = sellers.get(random.nextInt(sellers.size()));
            BigDecimal start = BigDecimal.valueOf(demo.startPrice());
            Item item = new Item();
            item.setName(demo.name());
            item.setDescription(demo.description());
            item.setCategory(demo.category());
            item.setStartPrice(start);
            item.setCurrentPrice(start);
            item.setBuyNowPrice(demo.buyNowOrFloor() > 0 ? BigDecimal.valueOf(demo.buyNowOrFloor()) : null);
            item.setSeller(seller);
            item.setCounty(COUNTIES.get(random.nextInt(COUNTIES.size())));
            item.setDelivery(com.DannyU.auction_engine.entity.Delivery.values()[random.nextInt(3)]);
            item.setEndTime(now.plusMinutes(120 + random.nextInt(10 * 24 * 60)));
            if (photos) {
                String key = demo.shape() + "-" + demo.color();
                item.getImageFilenames().add(pictures.computeIfAbsent(key, k -> sharedPicture(demo.shape(), demo.color())));
            }
            itemRepository.save(item);
            created.add(item);

            boolean sold = random.nextInt(100) < 5;
            if (sold || random.nextInt(100) < 45) {
                LocalDateTime until = sold ? now.minusHours(1 + random.nextInt(72)) : now;
                bulkBids(item, sellers, seller, random, until.minusHours(60), until, sold ? 3 + random.nextInt(5) : 1 + random.nextInt(6));
                if (sold) {
                    item.setEndTime(until);
                    bidRepository.findTopByItemIdOrderByAmountDesc(item.getId()).ifPresent(top -> {
                        item.setActive(false);
                        item.setWinner(top.getBidder());
                    });
                    itemRepository.save(item);
                }
            }
        }
        // About a third of the eligible listings join the running / next discount campaign
        campaignService.enrollDemo(created, random);
        taxonomyService.backfill();
        attributeService.backfill();
        return listings.size();
    }

    // The 20 sellers of the large catalogs (created on first use, deleted with the other demo data)
    private List<User> bulkSellers(Random random, LocalDateTime now) {
        List<User> sellers = new ArrayList<>();
        for (String name : BULK_SELLERS) {
            String username = PREFIX + name;
            sellers.add(userRepository.findByUsername(username).orElseGet(() -> {
                User user = new User();
                user.setUsername(username);
                user.setEmail(username + "@demo.licitatii.live");
                user.setPassword(passwordEncoder.encode(UUID.randomUUID().toString()));
                user.setCreatedAt(now.minusDays(20 + random.nextInt(300)));
                return userRepository.save(user);
            }));
        }
        return sellers;
    }

    // The monthly catalog: the admin page asks for 1000 listings (20 requests of 50) and each one lands where the site has
    // the fewest active listings - the subcategory (all 299, so every category and group gets some), the end day of the
    // next MONTH_DAYS days (~33 a day for 1000) and the county. The counts are read once per request with three grouped
    // queries, so every batch, and next month's catalog, keeps filling the gaps left by the others. Classic auctions only
    // (a Dutch listing changes price every minute for a month) and they all end in the same evening hour, so the closing
    // job wakes the database about one hour a day instead of all day.
    public static final int MONTH_DAYS = 30;
    public static final java.time.ZoneId ROMANIA = java.time.ZoneId.of("Europe/Bucharest");
    private static final int END_HOUR = 20;
    private static final int[] MONTH_COLORS = {0x6366f1, 0x0ea5e9, 0xf59e0b};
    private static final String[] CONDITIONS = {"Nou", "Nou fara eticheta", "Foarte buna", "Foarte buna", "Buna", "Buna", "Satisfacatoare"};
    private static final java.util.Set<Category> NO_CONDITION = java.util.EnumSet.of(Category.IMOBILIARE, Category.ANIMALE_PLANTE,
            Category.AGRICULTURA, Category.BUSINESS);

    @Transactional
    public int generateMonth(int count) {
        if (count < 1 || count > BULK_BATCH) {
            throw new IllegalArgumentException("Alege intre 1 si " + BULK_BATCH + " de produse pe cerere.");
        }
        Random random = new Random();
        LocalDateTime now = LocalDateTime.now();
        java.time.ZoneId zone = java.time.ZoneId.systemDefault();
        List<User> sellers = bulkSellers(random, now);

        java.util.Map<String, Subcategory> bySlug = new java.util.HashMap<>();
        for (Subcategory sub : subcategoryRepository.findByActiveTrueOrderByLevelAscSortOrderAsc()) {
            bySlug.put(sub.getSlug(), sub);
        }
        List<DemoMonthCatalog.Entry> entries = new ArrayList<>();
        for (DemoMonthCatalog.Entry entry : DemoMonthCatalog.entries()) {
            if (bySlug.containsKey(entry.slug())) {
                entries.add(entry);
            }
        }
        if (entries.isEmpty()) {
            throw new IllegalArgumentException("Nu exista subcategorii active.");
        }

        // What is active now, by subcategory, end day (Romanian date) and county
        java.util.Map<Integer, Integer> perSub = counts("""
                SELECT subcategory_id, COUNT(*) FROM items WHERE active AND subcategory_id IS NOT NULL GROUP BY subcategory_id""");
        java.time.LocalDate today = now.atZone(zone).withZoneSameInstant(ROMANIA).toLocalDate();
        List<java.time.LocalDate> days = new ArrayList<>();
        for (int d = 1; d <= MONTH_DAYS; d++) {
            days.add(today.plusDays(d));
        }
        java.util.Map<java.time.LocalDate, Integer> perDay = new java.util.HashMap<>();
        @SuppressWarnings("unchecked")
        List<Object[]> dayRows = entityManager.createNativeQuery("""
                        SELECT CAST(timezone('Europe/Bucharest', timezone(:zone, end_time)) AS date), COUNT(*) FROM items
                        WHERE active AND end_time > :now GROUP BY 1""")
                .setParameter("zone", zone.getId()).setParameter("now", now).getResultList();
        for (Object[] row : dayRows) {
            java.time.LocalDate day = row[0] instanceof java.sql.Date date ? date.toLocalDate() : (java.time.LocalDate) row[0];
            perDay.put(day, ((Number) row[1]).intValue());
        }
        java.util.Map<String, Integer> perCounty = new java.util.HashMap<>();
        @SuppressWarnings("unchecked")
        List<Object[]> countyRows = entityManager.createNativeQuery(
                "SELECT county, COUNT(*) FROM items WHERE active AND county IS NOT NULL GROUP BY county").getResultList();
        for (Object[] row : countyRows) {
            perCounty.put((String) row[0], ((Number) row[1]).intValue());
        }

        java.util.Map<String, String> pictures = new java.util.HashMap<>();
        List<Item> created = new ArrayList<>();
        List<LocalDateTime> posted = new ArrayList<>();
        for (int i = 0; i < count; i++) {
            DemoMonthCatalog.Entry entry = fewest(entries, e -> perSub.getOrDefault(bySlug.get(e.slug()).getId(), 0), random);
            Subcategory sub = bySlug.get(entry.slug());
            perSub.merge(sub.getId(), 1, Integer::sum);
            java.time.LocalDate day = fewest(days, d -> perDay.getOrDefault(d, 0), random);
            perDay.merge(day, 1, Integer::sum);
            String county = fewest(COUNTIES, c -> perCounty.getOrDefault(c, 0), random);
            perCounty.merge(county, 1, Integer::sum);

            String title = entry.titles().get(random.nextInt(entry.titles().size()));
            int value = DemoMonthCatalog.roundPrice(entry.minPrice() + random.nextDouble() * (entry.maxPrice() - entry.minPrice()));
            int start = Math.max(10, DemoMonthCatalog.roundPrice(value * (0.5 + random.nextDouble() * 0.3)));
            Integer buyNow = random.nextInt(100) < 55 ? Math.max(start + 10, DemoMonthCatalog.roundPrice(value * (1.1 + random.nextDouble() * 0.3))) : null;

            Item item = new Item();
            item.setName(title);
            item.setDescription(description(title, sub, county, random));
            item.setCategory(sub.getCategory());
            item.setSubcategoryId(sub.getId());
            item.setStartPrice(BigDecimal.valueOf(start));
            item.setCurrentPrice(BigDecimal.valueOf(start));
            item.setBuyNowPrice(buyNow == null ? null : BigDecimal.valueOf(buyNow));
            item.setSeller(sellers.get(random.nextInt(sellers.size())));
            item.setCounty(county);
            item.setDelivery(com.DannyU.auction_engine.entity.Delivery.values()[random.nextInt(3)]);
            item.setEndTime(day.atTime(END_HOUR, random.nextInt(60), random.nextInt(60)).atZone(ROMANIA)
                    .withZoneSameInstant(zone).toLocalDateTime());
            int color = MONTH_COLORS[random.nextInt(MONTH_COLORS.length)];
            item.getImageFilenames().add(pictures.computeIfAbsent(entry.shape() + "-" + color, k -> sharedPicture(entry.shape(), color)));
            itemRepository.save(item);
            created.add(item);

            // Put up 1-72 hours ago; about 45% already have a few bids since then
            LocalDateTime since = now.minusMinutes(60 + random.nextInt(71 * 60));
            posted.add(since);
            if (random.nextInt(100) < 45) {
                bulkBids(item, sellers, item.getSeller(), random, since, now, 1 + random.nextInt(6));
            }
        }
        entityManager.flush();
        // created_at is filled by Hibernate on insert; move it back to when the listing was "put up"
        for (int i = 0; i < created.size(); i++) {
            entityManager.createNativeQuery("UPDATE items SET created_at = :t WHERE id = :id")
                    .setParameter("t", posted.get(i)).setParameter("id", created.get(i).getId()).executeUpdate();
        }
        campaignService.enrollDemo(created, random);
        attributeService.backfill();
        return created.size();
    }

    // The option with the lowest count; ties are broken at random so equal gaps fill evenly
    private static <T> T fewest(List<T> options, java.util.function.ToIntFunction<T> count, Random random) {
        T best = null;
        int bestCount = Integer.MAX_VALUE;
        int ties = 0;
        for (T option : options) {
            int c = count.applyAsInt(option);
            if (c < bestCount) {
                best = option;
                bestCount = c;
                ties = 1;
            } else if (c == bestCount && random.nextInt(++ties) == 0) {
                best = option;
            }
        }
        return best;
    }

    private java.util.Map<Integer, Integer> counts(String sql) {
        java.util.Map<Integer, Integer> counts = new java.util.HashMap<>();
        @SuppressWarnings("unchecked")
        List<Object[]> rows = entityManager.createNativeQuery(sql).getResultList();
        for (Object[] row : rows) {
            counts.put(((Number) row[0]).intValue(), ((Number) row[1]).intValue());
        }
        return counts;
    }

    private static final String[] OPENINGS = {"Vand:", "Scot la licitatie:", "La vanzare:"};
    private static final String[] CLOSINGS = {"Pozele si detaliile suplimentare le trimit la cerere.", "Raspund repede la intrebari.",
            "Se poate vedea inainte de licitare.", "Factura si acte disponibile."};

    private static String description(String title, Subcategory sub, String county, Random random) {
        StringBuilder text = new StringBuilder(OPENINGS[random.nextInt(OPENINGS.length)]).append(' ')
                .append(title).append(". ");
        if (!NO_CONDITION.contains(sub.getCategory())) {
            text.append("Stare: ").append(CONDITIONS[random.nextInt(CONDITIONS.length)]).append(". ");
        }
        text.append("Bucuresti".equals(county) ? "Se afla in Bucuresti. " : "Se afla in judetul " + county + ". ").append(CLOSINGS[random.nextInt(CLOSINGS.length)]);
        return text.toString();
    }

    // Like addBids, for listings that may have no "buy now" price (then the bids stay under twice the start price)
    private void bulkBids(Item item, List<User> users, User seller, Random random, LocalDateTime from, LocalDateTime until, int count) {
        BigDecimal cap = item.getBuyNowPrice() != null ? item.getBuyNowPrice() : item.getStartPrice().multiply(BigDecimal.valueOf(2));
        long spread = Math.max(2, Duration.between(from, until).toMinutes() / Math.max(1, count));
        LocalDateTime time = from;
        BigDecimal price = item.getStartPrice();
        User last = null;
        for (int b = 0; b < count; b++) {
            User bidder;
            do {
                bidder = users.get(random.nextInt(users.size()));
            } while (bidder.getId().equals(seller.getId()) || (last != null && bidder.getId().equals(last.getId())));
            price = price.add(BidRules.increment(price).multiply(BigDecimal.valueOf(1 + random.nextInt(3))));
            time = time.plusMinutes(1 + random.nextLong(spread));
            if (price.compareTo(cap) >= 0 || time.isAfter(until)) {
                break;
            }
            Bid bid = new Bid();
            bid.setItem(item);
            bid.setBidder(bidder);
            bid.setAmount(price);
            bid.setCreatedAt(time);
            bidRepository.save(bid);
            item.setCurrentPrice(price);
            last = bidder;
        }
        itemRepository.save(item);
    }

    // Bids from other demo users spread over the last two days, below the "buy now" price
    private void addBids(Item item, List<User> users, User seller, Random random, LocalDateTime now, int count) {
        LocalDateTime time = now.minusHours(48);
        BigDecimal price = item.getStartPrice();
        User last = null;
        for (int b = 0; b < count; b++) {
            User bidder;
            do {
                bidder = users.get(random.nextInt(users.size()));
            } while (bidder.equals(seller) || bidder.equals(last));
            price = price.add(BidRules.increment(price).multiply(BigDecimal.valueOf(1 + random.nextInt(4))));
            time = time.plusMinutes(20 + random.nextInt(400));
            if (price.compareTo(item.getBuyNowPrice()) >= 0 || time.isAfter(now)) {
                break;
            }
            Bid bid = new Bid();
            bid.setItem(item);
            bid.setBidder(bidder);
            bid.setAmount(price);
            bid.setCreatedAt(time);
            bidRepository.save(bid);
            item.setCurrentPrice(price);
            last = bidder;
        }
        itemRepository.save(item);
    }

    private void review(Item item, User author, User target, int rating, String comment, LocalDateTime now) {
        Review review = new Review();
        review.setItem(item);
        review.setAuthor(author);
        review.setTarget(target);
        review.setRating((short) rating);
        review.setComment(comment);
        review.setCreatedAt(now.minusMinutes(30));
        reviewRepository.save(review);
    }

    public record DeleteStep(int deleted, int remaining) {
    }

    // Deletes the demo data one batch at a time (the admin page calls it until `remaining` is 0). Each call is a short
    // transaction of set-based statements: one big delete of thousands of listings with their bids, photos and
    // notifications took so long on the free Render instance and Neon database that the service was restarted (502).
    // The users' foreign keys cascade to almost everything; orders have no cascade on buyer/seller and PostgreSQL checks
    // those before a user -> item -> order cascade has run, so orders go first, then listings, and the users last.
    @Transactional
    public DeleteStep deleteBatch(int limit) {
        demoActivityService.cleanup(); // the admin's own demo listings first (their buyers are demo users); idempotent
        // Real users who bought from a demo seller and are still waiting get their money back
        @SuppressWarnings("unchecked")
        List<Integer> heldForRealBuyers = entityManager.createNativeQuery("""
                        SELECT o.item_id FROM orders o JOIN items i ON i.id = o.item_id
                        JOIN users s ON s.id = i.seller_id JOIN users b ON b.id = o.buyer_id
                        WHERE s.email LIKE :demo AND b.email NOT LIKE :demo AND o.status IN ('PAID', 'SHIPPED', 'DISPUTED')""")
                .setParameter("demo", DEMO_EMAILS).getResultList();
        heldForRealBuyers.forEach(orderService::refundBeforeDeletion);
        entityManager.flush();
        entityManager.clear();

        @SuppressWarnings("unchecked")
        List<Integer> ids = entityManager.createNativeQuery("""
                        SELECT i.id FROM items i JOIN users u ON u.id = i.seller_id WHERE u.email LIKE :demo ORDER BY i.id LIMIT :limit""")
                .setParameter("demo", DEMO_EMAILS).setParameter("limit", limit).getResultList();
        if (!ids.isEmpty()) {
            @SuppressWarnings("unchecked")
            List<String> images = entityManager.createNativeQuery("SELECT DISTINCT image_filename FROM item_photos WHERE item_id IN (:ids)")
                    .setParameter("ids", ids).getResultList();
            entityManager.createNativeQuery("DELETE FROM orders WHERE item_id IN (:ids)").setParameter("ids", ids).executeUpdate();
            entityManager.createNativeQuery("DELETE FROM items WHERE id IN (:ids)").setParameter("ids", ids).executeUpdate();
            // Pictures no listing uses any more (the bulk catalog shares one picture between many listings)
            if (!images.isEmpty()) {
                entityManager.createNativeQuery("""
                                DELETE FROM item_images f WHERE f.filename IN (:names)
                                AND NOT EXISTS (SELECT 1 FROM item_photos p WHERE p.image_filename = f.filename)""")
                        .setParameter("names", images).executeUpdate();
            }
        }
        int remaining = ((Number) entityManager.createNativeQuery(
                "SELECT COUNT(*) FROM items i JOIN users u ON u.id = i.seller_id WHERE u.email LIKE :demo")
                .setParameter("demo", DEMO_EMAILS).getSingleResult()).intValue();
        if (remaining == 0) {
            // Last step: what the demo users did elsewhere, then the users themselves (the rest cascades)
            entityManager.createNativeQuery("DELETE FROM bids WHERE bidder_id IN (SELECT id FROM users WHERE email LIKE :demo)")
                    .setParameter("demo", DEMO_EMAILS).executeUpdate();
            entityManager.createNativeQuery("""
                            DELETE FROM orders WHERE seller_id IN (SELECT id FROM users WHERE email LIKE :demo)
                            OR buyer_id IN (SELECT id FROM users WHERE email LIKE :demo)""")
                    .setParameter("demo", DEMO_EMAILS).executeUpdate();
            entityManager.createNativeQuery("DELETE FROM users WHERE email LIKE :demo AND left(username, 5) = 'demo_'")
                    .setParameter("demo", DEMO_EMAILS).executeUpdate();
        }
        entityManager.clear();
        return new DeleteStep(ids.size(), remaining);
    }

    private static final String DEMO_EMAILS = "%@demo.licitatii.live";

    // One picture per shape and colour for the bulk catalog, under a fixed name so later batches reuse it
    // (deleted with the demo data once no listing uses it). Drawn with a seed from the name: browsers cache pictures by
    // name, so a picture recreated after a delete must look the same
    private String sharedPicture(DemoImagePainter.Shape shape, int color) {
        String filename = "demo-bulk-" + shape.name().toLowerCase() + "-" + String.format("%06x", color & 0xffffff) + ".jpg";
        if (!itemImageRepository.existsById(filename)) {
            ItemImage stored = new ItemImage();
            stored.setFilename(filename);
            stored.setContentType("image/jpeg");
            stored.setData(DemoImagePainter.paint(shape, color, 0, new Random(filename.hashCode())));
            itemImageRepository.save(stored);
        }
        return filename;
    }

    private String saveImage(byte[] jpeg) {
        ItemImage stored = new ItemImage();
        stored.setFilename(UUID.randomUUID() + ".jpg");
        stored.setContentType("image/jpeg");
        stored.setData(jpeg);
        return itemImageRepository.save(stored).getFilename();
    }
}
