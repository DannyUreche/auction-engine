package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.AuctionType;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.Notification;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.WatchedItemRepository;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

// Seasonal discounts: campaigns come from the yearly calendar (SeasonalCalendar, this year and next, created
// automatically) or from an admin. A seller enrolls an ENGLISH item that has a "buy now" price with a discount; when the
// campaign starts the item's buy_now_price becomes the discounted price (original kept in campaign_items) and the
// watchers hear about it; when it ends the original price comes back. Every price change takes the item's row lock,
// like bids do. Bids are untouched: only the fixed "buy now" price is discounted.
@Service
@RequiredArgsConstructor
public class CampaignService {

    static final Set<String> THEMES = Set.of("VALENTINE", "WOMEN_DAY", "EASTER", "CHILDREN_DAY", "BACK_TO_SCHOOL", "BLACK_FRIDAY",
            "CHRISTMAS", "CUSTOM");
    static final int MIN_DISCOUNT = 5;

    private final EntityManager entityManager;
    private final ItemRepository itemRepository;
    private final WatchedItemRepository watchedItemRepository;
    private final NotificationService notificationService;
    private final ApplicationEventPublisher eventPublisher;
    private final org.springframework.transaction.PlatformTransactionManager transactionManager;

    // Reads for the lists every visit asks for (campaigns, deals): a @Transactional method takes a database connection
    // before its first line, and a connection alone wakes the free database, so the cached answers are returned
    // outside a transaction and only a miss reads through this template
    private org.springframework.transaction.support.TransactionTemplate readOnly() {
        org.springframework.transaction.support.TransactionTemplate template =
                new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        template.setReadOnly(true);
        return template;
    }

    private LocalDate calendarCheckedOn;

    public record Campaign(Integer id, String slug, String name, String theme, String description, LocalDateTime startsAt,
                           LocalDateTime endsAt, int maxDiscount, boolean automatic, String state, long items) {
    }

    public record Deal(Integer itemId, int discountPercent, BigDecimal originalBuyNow, String campaign, String slug, String theme,
                       LocalDateTime endsAt) {
    }

    public record CampaignItem(Item item, int discountPercent, BigDecimal originalBuyNow, boolean applied) {
    }

    public record CampaignPage(Campaign campaign, List<CampaignItem> items) {
    }

    public record Enrollment(Integer campaignId, int discountPercent, boolean applied, BigDecimal discountedBuyNow) {
    }

    public record SellerOptions(boolean eligible, String reason, BigDecimal baseBuyNow, List<Campaign> campaigns, List<Enrollment> enrollments) {
    }

    static LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }

    // ---------- Schedule ----------

    // Called every minute by BackgroundJobs, but only while the database is awake or a campaign starts/ends (QuietGate)
    @Transactional
    public void tick() {
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        if (!today.equals(calendarCheckedOn)) {
            ensureCalendar(today.getYear());
            calendarCheckedOn = today;
        }
        startAndFinish(now());
    }

    // The next start or end of a campaign (UTC, null = none)
    @Transactional(readOnly = true)
    public LocalDateTime nextDue() {
        Object value = entityManager.createNativeQuery("""
                        SELECT LEAST(MIN(starts_at) FILTER (WHERE NOT started), MIN(ends_at) FILTER (WHERE NOT finished))
                        FROM campaigns""")
                .getSingleResult();
        return value instanceof java.sql.Timestamp ts ? ts.toLocalDateTime() : (LocalDateTime) value;
    }

    // Creates the calendar campaigns of this year and the next that don't exist yet (never changes existing ones)
    @Transactional
    public void ensureCalendar(int year) {
        for (int y = year; y <= year + 1; y++) {
            for (SeasonalCalendar.Event e : SeasonalCalendar.forYear(y)) {
                entityManager.createNativeQuery("""
                                INSERT INTO campaigns (slug, name, theme, description, starts_at, ends_at, max_discount, automatic)
                                VALUES (:slug, :name, :theme, :description, :starts, :ends, :max, TRUE) ON CONFLICT (slug) DO NOTHING""")
                        .setParameter("slug", e.slug()).setParameter("name", e.name()).setParameter("theme", e.theme())
                        .setParameter("description", e.description()).setParameter("starts", e.startsAt()).setParameter("ends", e.endsAt())
                        .setParameter("max", e.maxDiscount()).executeUpdate();
            }
        }
        campaignRows = null;
    }

    @Transactional
    @SuppressWarnings("unchecked")
    public void startAndFinish(LocalDateTime now) {
        List<Object[]> ending = entityManager.createNativeQuery("SELECT id, name FROM campaigns WHERE NOT finished AND ends_at <= :now")
                .setParameter("now", now).getResultList();
        for (Object[] c : ending) {
            Integer id = ((Number) c[0]).intValue();
            for (Integer itemId : appliedItems(id)) {
                restore(id, itemId);
            }
            entityManager.createNativeQuery("UPDATE campaigns SET started = TRUE, finished = TRUE WHERE id = :id").setParameter("id", id).executeUpdate();
        }
        List<Object[]> starting = entityManager.createNativeQuery(
                        "SELECT id, name FROM campaigns WHERE NOT started AND starts_at <= :now AND ends_at > :now")
                .setParameter("now", now).getResultList();
        for (Object[] c : starting) {
            Integer id = ((Number) c[0]).intValue();
            List<Item> discounted = new ArrayList<>();
            List<Integer> enrolled = ((List<Number>) entityManager.createNativeQuery("SELECT item_id FROM campaign_items WHERE campaign_id = :id")
                    .setParameter("id", id).getResultList()).stream().map(Number::intValue).toList();
            for (Integer itemId : enrolled) {
                Item item = apply(id, itemId);
                if (item != null) {
                    discounted.add(item);
                }
            }
            entityManager.createNativeQuery("UPDATE campaigns SET started = TRUE WHERE id = :id").setParameter("id", id).executeUpdate();
            notifyWatchers((String) c[1], id, discounted);
        }
    }

    // One notification per watcher, naming the first discounted item they watch (and how many more)
    private void notifyWatchers(String campaign, Integer campaignId, List<Item> items) {
        Map<Integer, User> users = new LinkedHashMap<>();
        Map<Integer, List<Item>> byUser = new LinkedHashMap<>();
        for (Item item : items) {
            watchedItemRepository.findByItemId(item.getId()).stream()
                    .map(w -> w.getUser())
                    .filter(u -> !u.getId().equals(item.getSeller().getId()) && !u.isBlocked())
                    .forEach(u -> {
                        users.put(u.getId(), u);
                        byUser.computeIfAbsent(u.getId(), k -> new ArrayList<>()).add(item);
                    });
        }
        byUser.forEach((userId, watched) -> {
            User user = users.get(userId);
            Item first = watched.getFirst();
            String more = watched.size() > 1 ? " (si inca " + (watched.size() - 1) + " obiecte urmarite)" : "";
            notificationService.notify(user, Notification.Type.DEAL, first,
                    campaign + ": „" + first.getName() + "” se poate cumpara acum cu " + discountOf(campaignId, first.getId()) + "% mai ieftin" + more + ".");
        });
    }

    // ---------- Applying and restoring a discount ----------

    // Locks the item; returns it when the discount was applied (null if it no longer qualifies)
    private Item apply(Integer campaignId, Integer itemId) {
        Item item = itemRepository.findByIdForUpdate(itemId).orElse(null);
        Object[] row = enrollment(campaignId, itemId);
        if (item == null || row == null || Boolean.TRUE.equals(row[2]) || !Boolean.TRUE.equals(item.getActive())
                || item.getAuctionType() != AuctionType.ENGLISH || item.getBuyNowPrice() == null) {
            return null;
        }
        BigDecimal original = item.getBuyNowPrice();
        BigDecimal discounted = discounted(original, ((Number) row[0]).intValue());
        if (discounted.compareTo(item.getCurrentPrice()) <= 0) {
            return null; // the bids already reached the discounted price
        }
        item.setBuyNowPrice(discounted);
        itemRepository.save(item);
        entityManager.createNativeQuery("UPDATE campaign_items SET original_buy_now = :original, applied = TRUE WHERE campaign_id = :c AND item_id = :i")
                .setParameter("original", original).setParameter("c", campaignId).setParameter("i", itemId).executeUpdate();
        dealsChanged();
        eventPublisher.publishEvent(AuctionEvent.update(itemId, item.getCurrentPrice()));
        return item;
    }

    private void restore(Integer campaignId, Integer itemId) {
        Item item = itemRepository.findByIdForUpdate(itemId).orElse(null);
        Object[] row = enrollment(campaignId, itemId);
        if (row == null || !Boolean.TRUE.equals(row[2])) {
            return;
        }
        if (item != null && Boolean.TRUE.equals(item.getActive()) && row[1] != null) {
            item.setBuyNowPrice((BigDecimal) row[1]);
            itemRepository.save(item);
            eventPublisher.publishEvent(AuctionEvent.update(itemId, item.getCurrentPrice()));
        }
        // A sold item keeps applied = TRUE: it was sold during the campaign
        if (item != null && Boolean.TRUE.equals(item.getActive())) {
            entityManager.createNativeQuery("UPDATE campaign_items SET applied = FALSE WHERE campaign_id = :c AND item_id = :i")
                    .setParameter("c", campaignId).setParameter("i", itemId).executeUpdate();
            dealsChanged();
        }
    }

    // Whole lei above 20 RON (a "nice" price), otherwise bani
    static BigDecimal discounted(BigDecimal price, int percent) {
        BigDecimal value = price.multiply(BigDecimal.valueOf(100 - percent)).divide(BigDecimal.valueOf(100), 2, RoundingMode.HALF_UP);
        return value.compareTo(BigDecimal.valueOf(20)) > 0 ? value.setScale(0, RoundingMode.HALF_UP).setScale(2) : value;
    }

    // ---------- Sellers ----------

    @Transactional
    public Enrollment enroll(String username, Integer campaignId, Integer itemId, Integer percent) {
        Item item = ownItem(username, itemId);
        String problem = ineligible(item);
        if (problem != null) {
            throw new IllegalArgumentException(problem);
        }
        Campaign campaign = campaign(campaignId);
        if (!campaign.state().equals("UPCOMING") && !campaign.state().equals("RUNNING")) {
            throw new IllegalArgumentException("Campania s-a incheiat.");
        }
        if (!item.getEndTime().isAfter(campaign.startsAt())) {
            throw new IllegalArgumentException("Licitatia se termina inainte sa inceapa campania.");
        }
        if (percent == null || percent < MIN_DISCOUNT || percent > campaign.maxDiscount()) {
            throw new IllegalArgumentException("Reducerea trebuie sa fie intre " + MIN_DISCOUNT + "% si " + campaign.maxDiscount() + "%.");
        }
        Number overlapping = (Number) entityManager.createNativeQuery("""
                        SELECT COUNT(*) FROM campaign_items ci JOIN campaigns c ON c.id = ci.campaign_id
                        WHERE ci.item_id = :item AND c.id <> :id AND NOT c.finished AND c.starts_at < :ends AND c.ends_at > :starts""")
                .setParameter("item", itemId).setParameter("id", campaignId)
                .setParameter("starts", campaign.startsAt()).setParameter("ends", campaign.endsAt()).getSingleResult();
        if (overlapping.longValue() > 0) {
            throw new IllegalArgumentException("Obiectul e deja intr-o alta campanie in aceeasi perioada.");
        }
        Object[] existing = enrollment(campaignId, itemId);
        if (existing != null && Boolean.TRUE.equals(existing[2])) {
            restore(campaignId, itemId); // a new discount replaces the running one
        }
        entityManager.createNativeQuery("""
                        INSERT INTO campaign_items (campaign_id, item_id, discount_percent) VALUES (:c, :i, :p)
                        ON CONFLICT (campaign_id, item_id) DO UPDATE SET discount_percent = :p""")
                .setParameter("c", campaignId).setParameter("i", itemId).setParameter("p", percent).executeUpdate();
        boolean applied = campaign.state().equals("RUNNING") && apply(campaignId, itemId) != null;
        return new Enrollment(campaignId, percent, applied, discounted(applied ? enrollmentOriginal(campaignId, itemId) : baseBuyNow(item), percent));
    }

    @Transactional
    public void leave(String username, Integer campaignId, Integer itemId) {
        ownItem(username, itemId);
        restore(campaignId, itemId);
        entityManager.createNativeQuery("DELETE FROM campaign_items WHERE campaign_id = :c AND item_id = :i")
                .setParameter("c", campaignId).setParameter("i", itemId).executeUpdate();
    }

    // For the sell/edit view: may this item join a campaign, which ones, and where it is already enrolled
    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public SellerOptions options(String username, Integer itemId) {
        Item item = ownItem(username, itemId);
        List<Campaign> open = campaigns().stream()
                .filter(c -> c.state().equals("RUNNING") || c.state().equals("UPCOMING"))
                .filter(c -> item.getEndTime().isAfter(c.startsAt()))
                .toList();
        List<Enrollment> enrollments = ((List<Object[]>) entityManager.createNativeQuery("""
                        SELECT ci.campaign_id, ci.discount_percent, ci.applied, ci.original_buy_now FROM campaign_items ci
                        JOIN campaigns c ON c.id = ci.campaign_id WHERE ci.item_id = :item AND NOT c.finished""")
                .setParameter("item", itemId).getResultList()).stream()
                .map(r -> {
                    boolean applied = Boolean.TRUE.equals(r[2]);
                    BigDecimal base = applied ? (BigDecimal) r[3] : item.getBuyNowPrice();
                    int percent = ((Number) r[1]).intValue();
                    return new Enrollment(((Number) r[0]).intValue(), percent, applied, base == null ? null : discounted(base, percent));
                })
                .toList();
        String problem = ineligible(item);
        return new SellerOptions(problem == null, problem, baseBuyNow(item), open, enrollments);
    }

    // The item may not be edited while it is in a campaign that hasn't ended (the discount is based on its price)
    @Transactional(readOnly = true)
    public void checkEditable(Integer itemId) {
        @SuppressWarnings("unchecked")
        List<String> names = entityManager.createNativeQuery("""
                        SELECT c.name FROM campaign_items ci JOIN campaigns c ON c.id = ci.campaign_id
                        WHERE ci.item_id = :item AND NOT c.finished""")
                .setParameter("item", itemId).getResultList();
        if (!names.isEmpty()) {
            throw new IllegalArgumentException("Obiectul e inscris in campania „" + names.getFirst() + "”. Scoate-l din campanie ca sa il modifici.");
        }
    }

    // The item's own "buy now" price: the original while another campaign's discount is applied
    private BigDecimal baseBuyNow(Item item) {
        @SuppressWarnings("unchecked")
        List<BigDecimal> originals = entityManager.createNativeQuery(
                        "SELECT original_buy_now FROM campaign_items WHERE item_id = :item AND applied AND original_buy_now IS NOT NULL")
                .setParameter("item", item.getId()).getResultList();
        return originals.isEmpty() || !Boolean.TRUE.equals(item.getActive()) ? item.getBuyNowPrice() : originals.getFirst();
    }

    private static String ineligible(Item item) {
        if (!Boolean.TRUE.equals(item.getActive())) {
            return "Licitatia s-a incheiat.";
        }
        if (item.getAuctionType() != AuctionType.ENGLISH) {
            return "Licitatiile olandeze au deja pretul in scadere.";
        }
        if (item.getBuyNowPrice() == null) {
            return "Reducerea se aplica pretului „Cumpara acum”: adauga unul obiectului ca sa il inscrii.";
        }
        return null;
    }

    private Item ownItem(String username, Integer itemId) {
        Item item = itemRepository.findById(itemId).orElseThrow(() -> new IllegalArgumentException("Obiectul nu a fost gasit!"));
        if (!item.getSeller().getUsername().equals(username)) {
            throw new IllegalArgumentException("Doar vanzatorul poate inscrie obiectul intr-o campanie!");
        }
        return item;
    }

    // Demo data: about a third of the given eligible items join the running campaign (or the next one)
    @Transactional
    public void enrollDemo(List<Item> items, java.util.Random random) {
        ensureCalendar(LocalDate.now(ZoneOffset.UTC).getYear());
        List<Campaign> open = campaigns().stream().filter(c -> c.state().equals("RUNNING") || c.state().equals("UPCOMING")).toList();
        if (open.isEmpty() || items.isEmpty()) {
            return;
        }
        int[] discounts = {10, 15, 20, 25, 30, 40};
        for (Campaign campaign : open.subList(0, Math.min(2, open.size()))) {
            for (Item item : items) {
                if (!Boolean.TRUE.equals(item.getActive()) || ineligible(item) != null || !item.getEndTime().isAfter(campaign.startsAt())
                        || random.nextInt(3) != 0) {
                    continue;
                }
                int percent = Math.min(discounts[random.nextInt(discounts.length)], campaign.maxDiscount());
                try {
                    enroll(item.getSeller().getUsername(), campaign.id(), item.getId(), percent);
                } catch (IllegalArgumentException ignored) {
                    // already in an overlapping campaign
                }
            }
        }
    }

    // ---------- Admin ----------

    @Transactional
    public Campaign create(String name, String theme, String description, LocalDateTime startsAt, LocalDateTime endsAt, Integer maxDiscount) {
        if (name == null || name.isBlank() || name.length() > 80) {
            throw new IllegalArgumentException("Numele campaniei are intre 1 si 80 de caractere.");
        }
        String cleanTheme = theme == null || !THEMES.contains(theme) ? "CUSTOM" : theme;
        if (startsAt == null || endsAt == null || !endsAt.isAfter(startsAt) || !endsAt.isAfter(now())) {
            throw new IllegalArgumentException("Alege o perioada valida, care nu s-a incheiat deja.");
        }
        int max = maxDiscount == null ? 50 : maxDiscount;
        if (max < MIN_DISCOUNT || max > 90) {
            throw new IllegalArgumentException("Reducerea maxima trebuie sa fie intre 5% si 90%.");
        }
        String slug = slug(name) + "-" + Long.toString(System.currentTimeMillis() % 1_000_000, 36);
        entityManager.createNativeQuery("""
                        INSERT INTO campaigns (slug, name, theme, description, starts_at, ends_at, max_discount, automatic)
                        VALUES (:slug, :name, :theme, :description, :starts, :ends, :max, FALSE)""")
                .setParameter("slug", slug).setParameter("name", name.trim()).setParameter("theme", cleanTheme)
                .setParameter("description", description == null || description.isBlank() ? name.trim() : description.trim())
                .setParameter("starts", startsAt).setParameter("ends", endsAt).setParameter("max", max).executeUpdate();
        dealsChanged();
        return bySlug(slug).campaign();
    }

    // Restores the discounted prices first, then removes the campaign and its enrollments
    @Transactional
    public String delete(Integer campaignId) {
        Campaign campaign = campaign(campaignId);
        for (Integer itemId : appliedItems(campaignId)) {
            restore(campaignId, itemId);
        }
        entityManager.createNativeQuery("DELETE FROM campaigns WHERE id = :id").setParameter("id", campaignId).executeUpdate();
        dealsChanged();
        return campaign.name();
    }

    // ---------- Reading ----------

    private static final String CAMPAIGN_COLUMNS = """
            SELECT c.id, c.slug, c.name, c.theme, c.description, c.starts_at, c.ends_at, c.max_discount, c.automatic,
                   (SELECT COUNT(*) FROM campaign_items ci JOIN items i ON i.id = ci.item_id WHERE ci.campaign_id = c.id AND (ci.applied OR (i.active AND NOT c.started)))
            FROM campaigns c""";

    // Running, upcoming (next 12 months) and ended in the last 30 days, in date order. Asked on every visit (banner,
    // discount calendar), so the rows are kept for a minute and emptied when discounts or campaigns change; the
    // status (running, time left) is worked out again from the current time on every call
    private volatile List<Object[]> campaignRows;
    private volatile long campaignRowsAt;

    @SuppressWarnings("unchecked")
    public List<Campaign> campaigns() {
        LocalDateTime now = now();
        List<Object[]> rows = campaignRows;
        if (rows == null || System.currentTimeMillis() - campaignRowsAt > 60_000) {
            rows = readOnly().execute(status -> List.copyOf((List<Object[]>) entityManager.createNativeQuery(
                            CAMPAIGN_COLUMNS + " WHERE c.ends_at > :from AND c.starts_at < :to ORDER BY c.starts_at")
                    .setParameter("from", now.minusDays(30)).setParameter("to", now.plusMonths(12)).getResultList()));
            campaignRows = rows;
            campaignRowsAt = System.currentTimeMillis();
        }
        return rows.stream().map(r -> toCampaign(r, now)).toList();
    }

    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public CampaignPage bySlug(String slug) {
        List<Object[]> rows = entityManager.createNativeQuery(CAMPAIGN_COLUMNS + " WHERE c.slug = :slug").setParameter("slug", slug).getResultList();
        if (rows.isEmpty()) {
            throw new IllegalArgumentException("Campania nu a fost gasita!");
        }
        Campaign campaign = toCampaign(rows.getFirst(), now());
        List<Object[]> items = entityManager.createNativeQuery("""
                        SELECT ci.item_id, ci.discount_percent, ci.original_buy_now, ci.applied FROM campaign_items ci
                        JOIN items i ON i.id = ci.item_id WHERE ci.campaign_id = :id AND (i.active OR ci.applied)
                        ORDER BY i.active DESC, ci.discount_percent DESC, i.end_time""")
                .setParameter("id", campaign.id()).getResultList();
        Map<Integer, Item> byId = new LinkedHashMap<>();
        itemRepository.findAllById(items.stream().map(r -> ((Number) r[0]).intValue()).toList()).forEach(i -> byId.put(i.getId(), i));
        List<CampaignItem> list = items.stream()
                .filter(r -> byId.containsKey(((Number) r[0]).intValue()))
                .map(r -> new CampaignItem(byId.get(((Number) r[0]).intValue()), ((Number) r[1]).intValue(),
                        r[2] == null ? byId.get(((Number) r[0]).intValue()).getBuyNowPrice() : (BigDecimal) r[2], Boolean.TRUE.equals(r[3])))
                .toList();
        return new CampaignPage(campaign, list);
    }

    // Discounts running right now, by item (item cards and the item page show the badge and the old price). Every
    // visit asks for them once, so they are kept in memory until a discount is applied or restored (5 minutes at
    // most: a listing that closes leaves the list then). The query sends each campaign once with its items as arrays
    // instead of repeating the campaign's name, slug and theme on every row.
    private volatile List<Deal> dealsCache;
    private volatile long dealsAt;

    public List<Deal> deals() {
        List<Deal> cached = dealsCache;
        if (cached != null && System.currentTimeMillis() - dealsAt < 5 * 60_000) {
            return cached;
        }
        List<Deal> list = readOnly().execute(status -> loadDeals());
        dealsCache = list;
        dealsAt = System.currentTimeMillis();
        return list;
    }

    @SuppressWarnings("unchecked")
    private List<Deal> loadDeals() {
        List<Deal> deals = new ArrayList<>();
        for (Object[] r : (List<Object[]>) entityManager.createNativeQuery("""
                        SELECT c.name, c.slug, c.theme, c.ends_at,
                               array_agg(ci.item_id ORDER BY ci.item_id), array_agg(ci.discount_percent ORDER BY ci.item_id),
                               array_agg(ci.original_buy_now ORDER BY ci.item_id)
                        FROM campaign_items ci JOIN campaigns c ON c.id = ci.campaign_id JOIN items i ON i.id = ci.item_id
                        WHERE ci.applied AND NOT c.finished AND i.active
                        GROUP BY c.id, c.name, c.slug, c.theme, c.ends_at""")
                .getResultList()) {
            Object[] items = asArray(r[4]);
            Object[] percents = asArray(r[5]);
            Object[] originals = asArray(r[6]);
            for (int k = 0; k < items.length; k++) {
                deals.add(new Deal(((Number) items[k]).intValue(), ((Number) percents[k]).intValue(),
                        originals[k] == null ? null : new BigDecimal(originals[k].toString()), (String) r[0], (String) r[1], (String) r[2], toTime(r[3])));
            }
        }
        deals.sort(java.util.Comparator.comparing(Deal::itemId));
        return List.copyOf(deals);
    }

    private static Object[] asArray(Object value) {
        try {
            return value instanceof java.sql.Array array ? (Object[]) array.getArray() : (Object[]) value;
        } catch (java.sql.SQLException e) {
            throw new IllegalStateException(e);
        }
    }

    // A discount was applied or restored: read the deals again (now, and once more after the commit, so a request
    // between the two can't keep the old list)
    private void dealsChanged() {
        dealsCache = null;
        campaignRows = null;
        if (org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
            org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
                    new org.springframework.transaction.support.TransactionSynchronization() {
                        @Override
                        public void afterCompletion(int status) {
                            dealsCache = null;
                            campaignRows = null;
                        }
                    });
        }
    }

    private Campaign campaign(Integer id) {
        @SuppressWarnings("unchecked")
        List<Object[]> rows = entityManager.createNativeQuery(CAMPAIGN_COLUMNS + " WHERE c.id = :id").setParameter("id", id).getResultList();
        if (rows.isEmpty()) {
            throw new IllegalArgumentException("Campania nu a fost gasita!");
        }
        return toCampaign(rows.getFirst(), now());
    }

    private static Campaign toCampaign(Object[] r, LocalDateTime now) {
        LocalDateTime starts = toTime(r[5]);
        LocalDateTime ends = toTime(r[6]);
        String state = !ends.isAfter(now) ? "ENDED" : starts.isAfter(now) ? "UPCOMING" : "RUNNING";
        return new Campaign(((Number) r[0]).intValue(), (String) r[1], (String) r[2], (String) r[3], (String) r[4], starts, ends,
                ((Number) r[7]).intValue(), Boolean.TRUE.equals(r[8]), state, ((Number) r[9]).longValue());
    }

    @SuppressWarnings("unchecked")
    private List<Integer> appliedItems(Integer campaignId) {
        return ((List<Number>) entityManager.createNativeQuery("SELECT item_id FROM campaign_items WHERE campaign_id = :id AND applied")
                .setParameter("id", campaignId).getResultList()).stream().map(Number::intValue).toList();
    }

    // [discount_percent, original_buy_now, applied] or null
    @SuppressWarnings("unchecked")
    private Object[] enrollment(Integer campaignId, Integer itemId) {
        List<Object[]> rows = entityManager.createNativeQuery(
                        "SELECT discount_percent, original_buy_now, applied FROM campaign_items WHERE campaign_id = :c AND item_id = :i")
                .setParameter("c", campaignId).setParameter("i", itemId).getResultList();
        return rows.isEmpty() ? null : rows.getFirst();
    }

    private BigDecimal enrollmentOriginal(Integer campaignId, Integer itemId) {
        Object[] row = enrollment(campaignId, itemId);
        return (BigDecimal) row[1];
    }

    private int discountOf(Integer campaignId, Integer itemId) {
        Object[] row = enrollment(campaignId, itemId);
        return row == null ? 0 : ((Number) row[0]).intValue();
    }

    static String slug(String name) {
        String plain = java.text.Normalizer.normalize(name.toLowerCase(), java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        String slug = plain.replaceAll("[^a-z0-9]+", "-").replaceAll("(^-|-$)", "");
        return slug.isEmpty() ? "campanie" : slug.length() > 30 ? slug.substring(0, 30) : slug;
    }

    private static LocalDateTime toTime(Object value) {
        return value instanceof java.sql.Timestamp ts ? ts.toLocalDateTime() : (LocalDateTime) value;
    }
}
