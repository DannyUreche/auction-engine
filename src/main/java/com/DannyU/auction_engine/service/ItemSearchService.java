package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.AuctionType;
import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.entity.Counties;
import com.DannyU.auction_engine.entity.Item;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Order;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

// Search over the active auctions, done in the database: text, category, subcategory, county, price, auction types,
// sorting and pages. Also counts the matches per category (ignoring the category filter) and, inside the chosen
// category, per subcategory (ignoring the subcategory filter), for the menus.
@Service
@RequiredArgsConstructor
public class ItemSearchService {

    public static final int MAX_PAGE_SIZE = 48;

    private final EntityManager entityManager;

    // subcategoryIds: a subcategory with its descendants (null = any); type: one or more of buy|dutch|today|soon,
    // comma separated (an item matching any of them is shown)
    public record Filters(String q, Category category, Set<Integer> subcategoryIds, String county, BigDecimal min, BigDecimal max,
                          String type, String sort) {
        public Filters(String q, Category category, String county, BigDecimal min, BigDecimal max, String type, String sort) {
            this(q, category, null, county, min, max, type, sort);
        }
    }

    public static final Set<String> TYPES = Set.of("buy", "dutch", "today", "soon");

    public record Page(List<Item> items, long total, int page, int size, int totalPages,
                       Map<Category, Long> categoryCounts, long allCategories, Map<Integer, Long> subcategoryCounts) {
    }

    private enum Scope { ALL, NO_CATEGORY, NO_SUBCATEGORY }

    @Transactional(readOnly = true)
    public Page search(Filters filters, int page, int size) {
        int safeSize = Math.clamp(size, 1, MAX_PAGE_SIZE);
        int safePage = Math.max(page, 0);
        LocalDateTime now = LocalDateTime.now();
        CriteriaBuilder cb = entityManager.getCriteriaBuilder();

        CriteriaQuery<Item> query = cb.createQuery(Item.class);
        Root<Item> item = query.from(Item.class);
        query.select(item).where(predicates(cb, item, filters, now, Scope.ALL)).orderBy(order(cb, item, filters.sort()));
        List<Item> items = entityManager.createQuery(query)
                .setFirstResult(safePage * safeSize)
                .setMaxResults(safeSize)
                .getResultList();

        CriteriaQuery<Long> countQuery = cb.createQuery(Long.class);
        Root<Item> counted = countQuery.from(Item.class);
        countQuery.select(cb.count(counted)).where(predicates(cb, counted, filters, now, Scope.ALL));
        long total = entityManager.createQuery(countQuery).getSingleResult();

        CriteriaQuery<Object[]> perCategory = cb.createQuery(Object[].class);
        Root<Item> grouped = perCategory.from(Item.class);
        perCategory.multiselect(grouped.get("category"), cb.count(grouped))
                .where(predicates(cb, grouped, filters, now, Scope.NO_CATEGORY))
                .groupBy(grouped.get("category"));
        Map<Category, Long> counts = new EnumMap<>(Category.class);
        long all = 0;
        for (Object[] row : entityManager.createQuery(perCategory).getResultList()) {
            counts.put((Category) row[0], (Long) row[1]);
            all += (Long) row[1];
        }
        Map<Integer, Long> subCounts = new HashMap<>();
        if (filters.category() != null) {
            CriteriaQuery<Object[]> perSub = cb.createQuery(Object[].class);
            Root<Item> bySub = perSub.from(Item.class);
            perSub.multiselect(bySub.get("subcategoryId"), cb.count(bySub))
                    .where(cb.and(predicates(cb, bySub, filters, now, Scope.NO_SUBCATEGORY)), cb.isNotNull(bySub.get("subcategoryId")))
                    .groupBy(bySub.get("subcategoryId"));
            for (Object[] row : entityManager.createQuery(perSub).getResultList()) {
                subCounts.put((Integer) row[0], (Long) row[1]);
            }
        }
        int totalPages = (int) Math.ceil(total / (double) safeSize);
        return new Page(items, total, safePage, safeSize, totalPages, counts, all, subCounts);
    }

    public record CountyCount(String county, long items) {
    }

    // Every county (alphabetical, also the ones without auctions) with its number of active auctions
    @Transactional(readOnly = true)
    public List<CountyCount> counties() {
        Map<String, Long> counts = new java.util.HashMap<>();
        for (Object[] row : entityManager.createQuery(
                "SELECT i.county, COUNT(i) FROM Item i WHERE i.active = true AND i.county IS NOT NULL GROUP BY i.county",
                Object[].class).getResultList()) {
            counts.put((String) row[0], (Long) row[1]);
        }
        return Counties.ALL.stream().map(county -> new CountyCount(county, counts.getOrDefault(county, 0L))).toList();
    }

    private Predicate[] predicates(CriteriaBuilder cb, Root<Item> item, Filters filters, LocalDateTime now, Scope scope) {
        List<Predicate> list = new ArrayList<>();
        list.add(cb.isTrue(item.get("active")));
        if (filters.q() != null && !filters.q().isBlank()) {
            String pattern = "%" + escapeLike(filters.q().trim().toLowerCase(Locale.ROOT)) + "%";
            list.add(cb.or(
                    cb.like(cb.lower(item.get("name")), pattern, '\\'),
                    cb.like(cb.lower(item.get("description")), pattern, '\\')));
        }
        if (scope != Scope.NO_CATEGORY && filters.category() != null) {
            list.add(cb.equal(item.get("category"), filters.category()));
        }
        if (scope == Scope.ALL && filters.subcategoryIds() != null && !filters.subcategoryIds().isEmpty()) {
            list.add(item.get("subcategoryId").in(filters.subcategoryIds()));
        }
        if (filters.county() != null && !filters.county().isBlank()) {
            list.add(cb.equal(item.get("county"), Counties.canonical(filters.county())));
        }
        if (filters.min() != null) {
            list.add(cb.greaterThanOrEqualTo(item.get("currentPrice"), filters.min()));
        }
        if (filters.max() != null) {
            list.add(cb.lessThanOrEqualTo(item.get("currentPrice"), filters.max()));
        }
        Predicate started = cb.or(cb.isNull(item.get("startTime")), cb.lessThanOrEqualTo(item.get("startTime"), now));
        List<Predicate> types = new ArrayList<>();
        for (String type : types(filters.type())) {
            types.add(switch (type) {
                case "buy" -> cb.and(started, cb.equal(item.get("auctionType"), AuctionType.ENGLISH),
                        cb.isNotNull(item.get("buyNowPrice")), cb.lessThan(item.get("currentPrice"), item.get("buyNowPrice")));
                case "dutch" -> cb.equal(item.get("auctionType"), AuctionType.DUTCH);
                case "today" -> cb.and(started, cb.lessThan(item.get("endTime"), now.plusHours(24)));
                default -> cb.greaterThan(item.get("startTime"), now); // soon
            });
        }
        if (!types.isEmpty()) {
            list.add(cb.or(types.toArray(Predicate[]::new)));
        }
        return list.toArray(Predicate[]::new);
    }

    private List<Order> order(CriteriaBuilder cb, Root<Item> item, String sort) {
        return switch (sort == null ? "" : sort) {
            case "price-asc" -> List.of(cb.asc(item.get("currentPrice")), cb.asc(item.get("id")));
            case "price-desc" -> List.of(cb.desc(item.get("currentPrice")), cb.asc(item.get("id")));
            case "newest" -> List.of(cb.desc(item.get("id")));
            case "oldest" -> List.of(cb.asc(item.get("id")));
            default -> List.of(cb.asc(item.get("endTime")), cb.asc(item.get("id")));
        };
    }

    // "buy,dutch" -> [buy, dutch]; unknown values are ignored (empty = every type)
    static List<String> types(String type) {
        if (type == null || type.isBlank()) {
            return List.of();
        }
        return Arrays.stream(type.split(",")).map(String::trim).filter(TYPES::contains).distinct().toList();
    }

    // % and _ typed by the user are searched literally
    private static String escapeLike(String text) {
        return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_");
    }
}
