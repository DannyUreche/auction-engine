package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.AuctionType;
import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.entity.Counties;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.ItemAttribute;
import jakarta.persistence.EntityManager;
import jakarta.persistence.criteria.AbstractQuery;
import jakarta.persistence.criteria.CriteriaBuilder;
import jakarta.persistence.criteria.CriteriaQuery;
import jakarta.persistence.criteria.Order;
import jakarta.persistence.criteria.Join;
import jakarta.persistence.criteria.Predicate;
import jakarta.persistence.criteria.Root;
import jakarta.persistence.criteria.Subquery;
import jakarta.persistence.criteria.Expression;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

// Search over the active auctions, done in the database: text, category, subcategory, county, price, auction types,
// sorting and pages. Also counts the matches per category (ignoring the category filter) and, inside the chosen
// category, per subcategory (ignoring the subcategory filter), for the menus.
@Service
@RequiredArgsConstructor
public class ItemSearchService {

    public static final int MAX_PAGE_SIZE = 50;

    private final EntityManager entityManager;
    private final TaxonomyService taxonomyService;
    private final AttributeService attributeService;
    private final SmartSearch smartSearch;

    // subcategoryIds: a subcategory with its descendants (null = any); type: one or more of buy|dutch|today|soon,
    // comma separated (an item matching any of them is shown)
    // attributes: characteristic filters of the chosen subcategory (AND between them)
    public record Filters(String q, Category category, Set<Integer> subcategoryIds, String county, BigDecimal min, BigDecimal max,
                          String type, String sort, List<AttributeFilter> attributes) {
        public Filters(String q, Category category, String county, BigDecimal min, BigDecimal max, String type, String sort) {
            this(q, category, null, county, min, max, type, sort, List.of());
        }
    }

    // values: any of them (a list characteristic); min / max: a range (a number characteristic)
    public record AttributeFilter(String key, Set<String> values, BigDecimal min, BigDecimal max) {
    }

    public static final Set<String> TYPES = Set.of("buy", "dutch", "today", "soon");

    public record Page(List<Item> items, long total, int page, int size, int totalPages,
                       Map<Category, Long> categoryCounts, long allCategories, Map<Integer, Long> subcategoryCounts,
                       Map<String, Map<String, Long>> attributeCounts, String didYouMean, boolean relaxed) {
    }

    // The understood query words; relaxed = one word may be missing (only when no listing has all of them)
    private record Text(List<SmartSearch.Term> terms, boolean relaxed) {
    }

    private Text text(Filters filters) {
        return new Text(smartSearch.terms(filters.q()), false);
    }

    private enum Scope { ALL, NO_CATEGORY, NO_SUBCATEGORY }

    // The filters from the URL parameters of a search (GET /api/items/search, a saved search) and the list
    // characteristics whose values are counted
    public record Request(Filters filters, List<String> countKeys) {
    }

    // q, cat, sub, county, min, max, type, sort; with sub also a.<key>=v1,v2 (list characteristics) and
    // a.<key>.min / a.<key>.max (numbers). Unknown characteristic keys and values are ignored; an unknown category,
    // subcategory or county is an error (400)
    public Request parse(Map<String, String> params) {
        String cat = params.get("cat");
        Category category = null;
        if (cat != null && !cat.isBlank()) {
            try {
                category = Category.valueOf(cat);
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException("Categorie necunoscuta: " + cat);
            }
        }
        String sub = params.get("sub");
        Set<Integer> subIds = null;
        List<AttributeFilter> attributes = new ArrayList<>();
        List<String> countKeys = new ArrayList<>();
        if (sub != null && !sub.isBlank()) {
            var node = taxonomyService.bySlug(sub).orElseThrow(() -> new IllegalArgumentException("Subcategorie necunoscuta: " + sub));
            if (category == null) {
                category = node.getCategory();
            }
            subIds = taxonomyService.withDescendants(sub);
            for (AttributeService.Definition definition : attributeService.forSlug(sub)) {
                if (definition.kind() == AttributeService.Kind.SELECT) {
                    countKeys.add(definition.key());
                    String chosen = params.get("a." + definition.key());
                    Set<String> values = new java.util.LinkedHashSet<>();
                    if (chosen != null) {
                        for (String value : chosen.split(",")) {
                            definition.option(value).ifPresent(values::add);
                        }
                    }
                    if (!values.isEmpty()) {
                        attributes.add(new AttributeFilter(definition.key(), values, null, null));
                    }
                } else if (definition.kind() == AttributeService.Kind.NUMBER) {
                    BigDecimal from = number(params.get("a." + definition.key() + ".min"));
                    BigDecimal to = number(params.get("a." + definition.key() + ".max"));
                    if (from != null || to != null) {
                        attributes.add(new AttributeFilter(definition.key(), null, from, to));
                    }
                }
            }
        }
        String county = params.get("county");
        if (county != null && !county.isBlank()) {
            county = Counties.canonical(county);
        }
        return new Request(new Filters(params.get("q"), category, subIds, county, price(params.get("min")), price(params.get("max")),
                params.get("type"), params.get("sort"), attributes), countKeys);
    }

    private static BigDecimal number(String raw) {
        return raw == null || raw.isBlank() ? null : AttributeService.parseNumber(raw);
    }

    private static BigDecimal price(String raw) {
        if (raw == null || raw.isBlank()) {
            return null;
        }
        try {
            BigDecimal value = new BigDecimal(raw.trim());
            if (value.signum() < 0) {
                throw new IllegalArgumentException("Pretul nu poate fi negativ!");
            }
            return value;
        } catch (NumberFormatException e) {
            throw new IllegalArgumentException("Pret invalid: " + raw);
        }
    }

    // How many active auctions match (the saved searches show it)
    @Transactional(readOnly = true)
    public long count(Filters filters) {
        Text text = text(filters);
        CriteriaBuilder cb = entityManager.getCriteriaBuilder();
        CriteriaQuery<Long> query = cb.createQuery(Long.class);
        Root<Item> item = query.from(Item.class);
        query.select(cb.count(item)).where(predicates(cb, query, item, filters, text, LocalDateTime.now(), Scope.ALL, null));
        return entityManager.createQuery(query).getSingleResult();
    }

    // Whether this item is among the results of the search (a saved search and a newly opened auction)
    @Transactional(readOnly = true)
    public boolean matches(Filters filters, Integer itemId) {
        Text text = text(filters);
        CriteriaBuilder cb = entityManager.getCriteriaBuilder();
        CriteriaQuery<Long> query = cb.createQuery(Long.class);
        Root<Item> item = query.from(Item.class);
        List<Predicate> where = new ArrayList<>(Arrays.asList(predicates(cb, query, item, filters, text, LocalDateTime.now(), Scope.ALL, null)));
        where.add(cb.equal(item.get("id"), itemId));
        query.select(cb.count(item)).where(where.toArray(Predicate[]::new));
        return entityManager.createQuery(query).getSingleResult() > 0;
    }

    @Transactional(readOnly = true)
    public Page search(Filters filters, int page, int size) {
        return search(filters, page, size, List.of());
    }

    // countKeys: the list characteristics to count the matches of, per value (each ignoring its own filter)
    @Transactional(readOnly = true)
    public Page search(Filters filters, int page, int size, List<String> countKeys) {
        int safeSize = Math.clamp(size, 1, MAX_PAGE_SIZE);
        int safePage = Math.clamp(page, 0, 100_000); // page * size must not overflow into a negative offset
        LocalDateTime now = LocalDateTime.now();
        CriteriaBuilder cb = entityManager.getCriteriaBuilder();
        Text text = text(filters);

        long total = total(cb, filters, text, now);
        // no listing has every word: show the ones missing a single word rather than an empty page
        if (total == 0 && text.terms().size() >= 2) {
            Text relaxed = new Text(text.terms(), true);
            long found = total(cb, filters, relaxed, now);
            if (found > 0) {
                text = relaxed;
                total = found;
            }
        }

        CriteriaQuery<Item> query = cb.createQuery(Item.class);
        Root<Item> item = query.from(Item.class);
        query.select(item).where(predicates(cb, query, item, filters, text, now, Scope.ALL, null)).orderBy(order(cb, item, filters, text));
        List<Item> items = entityManager.createQuery(query)
                .setFirstResult(safePage * safeSize)
                .setMaxResults(safeSize)
                .getResultList();

        CriteriaQuery<Object[]> perCategory = cb.createQuery(Object[].class);
        Root<Item> grouped = perCategory.from(Item.class);
        perCategory.multiselect(grouped.get("category"), cb.count(grouped))
                .where(predicates(cb, perCategory, grouped, filters, text, now, Scope.NO_CATEGORY, null))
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
                    .where(cb.and(predicates(cb, perSub, bySub, filters, text, now, Scope.NO_SUBCATEGORY, null)), cb.isNotNull(bySub.get("subcategoryId")))
                    .groupBy(bySub.get("subcategoryId"));
            for (Object[] row : entityManager.createQuery(perSub).getResultList()) {
                subCounts.put((Integer) row[0], (Long) row[1]);
            }
        }
        Map<String, Map<String, Long>> attributeCounts = new LinkedHashMap<>();
        countKeys.forEach(key -> attributeCounts.put(key, new LinkedHashMap<>()));
        Set<String> filtered = new HashSet<>();
        filters.attributes().forEach(f -> filtered.add(f.key()));
        // keys without a filter of their own: one query; each filtered key: a query without its own filter
        List<String> plain = countKeys.stream().filter(key -> !filtered.contains(key)).toList();
        if (!plain.isEmpty()) {
            countValues(cb, filters, text, now, plain, null, attributeCounts);
        }
        Text chosen = text;
        countKeys.stream().filter(filtered::contains).forEach(key -> countValues(cb, filters, chosen, now, List.of(key), key, attributeCounts));
        int totalPages = (int) Math.ceil(total / (double) safeSize);
        String didYouMean = text.terms().isEmpty() ? null : smartSearch.didYouMean(text.terms());
        return new Page(items, total, safePage, safeSize, totalPages, counts, all, subCounts, attributeCounts, didYouMean, text.relaxed());
    }

    private long total(CriteriaBuilder cb, Filters filters, Text text, LocalDateTime now) {
        CriteriaQuery<Long> countQuery = cb.createQuery(Long.class);
        Root<Item> counted = countQuery.from(Item.class);
        countQuery.select(cb.count(counted)).where(predicates(cb, countQuery, counted, filters, text, now, Scope.ALL, null));
        return entityManager.createQuery(countQuery).getSingleResult();
    }

    private void countValues(CriteriaBuilder cb, Filters filters, Text text, LocalDateTime now, List<String> keys, String skip,
                             Map<String, Map<String, Long>> into) {
        CriteriaQuery<Object[]> query = cb.createQuery(Object[].class);
        Root<Item> item = query.from(Item.class);
        Join<Item, ItemAttribute> attribute = item.join("attributeValues");
        query.multiselect(attribute.get("attrKey"), attribute.get("value"), cb.count(item))
                .where(cb.and(predicates(cb, query, item, filters, text, now, Scope.ALL, skip)), attribute.get("attrKey").in(keys))
                .groupBy(attribute.get("attrKey"), attribute.get("value"));
        for (Object[] row : entityManager.createQuery(query).getResultList()) {
            into.get((String) row[0]).put((String) row[1], (Long) row[2]);
        }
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

    // skipAttribute: the characteristic whose own filter is left out (for its counts); null = none
    private Predicate[] predicates(CriteriaBuilder cb, AbstractQuery<?> query, Root<Item> item, Filters filters, Text text, LocalDateTime now,
                                   Scope scope, String skipAttribute) {
        List<Predicate> list = new ArrayList<>();
        list.add(cb.isTrue(item.get("active")));
        // every word must fit (relaxed: all but one) - see SmartSearch for what fits
        List<Predicate> words = text.terms().stream().map(term -> fits(cb, item, term)).toList();
        if (!words.isEmpty() && !text.relaxed()) {
            list.addAll(words);
        } else if (!words.isEmpty()) {
            Expression<Integer> found = cb.literal(0);
            for (Predicate word : words) {
                found = cb.sum(found, cb.<Integer>selectCase().when(word, 1).otherwise(0));
            }
            list.add(cb.greaterThanOrEqualTo(found, words.size() - 1));
        }
        if (scope != Scope.NO_CATEGORY && filters.category() != null) {
            list.add(cb.equal(item.get("category"), filters.category()));
        }
        if (scope == Scope.ALL && filters.subcategoryIds() != null && !filters.subcategoryIds().isEmpty()) {
            list.add(item.get("subcategoryId").in(filters.subcategoryIds()));
        }
        for (AttributeFilter filter : filters.attributes() == null ? List.<AttributeFilter>of() : filters.attributes()) {
            if (filter.key().equals(skipAttribute)) {
                continue;
            }
            Subquery<Integer> exists = query.subquery(Integer.class);
            Root<Item> same = exists.correlate(item);
            Join<Item, ItemAttribute> attribute = same.join("attributeValues");
            List<Predicate> match = new ArrayList<>();
            match.add(cb.equal(attribute.get("attrKey"), filter.key()));
            if (filter.values() != null && !filter.values().isEmpty()) {
                match.add(attribute.get("value").in(filter.values()));
            }
            if (filter.min() != null) {
                match.add(cb.greaterThanOrEqualTo(attribute.get("num"), filter.min()));
            }
            if (filter.max() != null) {
                match.add(cb.lessThanOrEqualTo(attribute.get("num"), filter.max()));
            }
            exists.select(cb.literal(1)).where(match.toArray(Predicate[]::new));
            list.add(cb.exists(exists));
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

    // One query word in the listing: the word itself (ignoring diacritics), another form or a typo of it, a synonym,
    // or the listing's subcategory / category (SmartSearch works these out; search_doc is ' word word ... ', V58)
    private Predicate fits(CriteriaBuilder cb, Root<Item> item, SmartSearch.Term term) {
        Expression<String> doc = item.get("searchDoc");
        List<Predicate> any = new ArrayList<>();
        any.add(literally(cb, doc, term));
        alternatives(cb, doc, term, any);
        term.nearWords().forEach(word -> any.add(cb.like(doc, "% " + word + " %")));
        if (!term.subcategoryIds().isEmpty()) {
            any.add(item.get("subcategoryId").in(term.subcategoryIds()));
        }
        if (!term.categories().isEmpty()) {
            any.add(item.get("category").in(term.categories()));
        }
        return cb.or(any.toArray(Predicate[]::new));
    }

    // the typed word as it is: anywhere, or under 4 letters only at the start of a word ("tel" is not in "hotel")
    private Predicate literally(CriteriaBuilder cb, Expression<String> doc, SmartSearch.Term term) {
        return cb.like(doc, (term.shortWord() ? "% " : "%") + term.word() + "%");
    }

    // stems and split model numbers anywhere, synonyms at the start of a word, short synonyms as whole words
    // (every text is [a-z0-9 ] only, so nothing in it is a LIKE wildcard)
    private void alternatives(CriteriaBuilder cb, Expression<String> doc, SmartSearch.Term term, List<Predicate> into) {
        term.contains().forEach(text -> into.add(cb.like(doc, "%" + text + "%")));
        term.prefixes().forEach(text -> into.add(cb.like(doc, "% " + text + "%")));
        term.wholeWords().forEach(text -> into.add(cb.like(doc, "% " + text + " %")));
    }

    // With a text query the best matches come first, each word scoring 0 (in the name) .. 6 (missing, relaxed only):
    // 0 in the name, 1 in the description, 2 another form or a synonym, 3 only with a typo, 4 only through the
    // subcategory or category. Equal scores keep the chosen order.
    private List<Order> order(CriteriaBuilder cb, Root<Item> item, Filters filters, Text text) {
        if (text.terms().isEmpty()) {
            return order(cb, item, filters.sort());
        }
        // the name alone, shaped like search_doc
        Expression<String> words = cb.function("regexp_replace", String.class,
                cb.function("search_norm", String.class, item.get("name")), cb.literal("[^a-z0-9]+"), cb.literal(" "), cb.literal("g"));
        Expression<String> name = cb.concat(cb.concat(" ", words), " ");
        Expression<String> doc = item.get("searchDoc");
        Expression<Integer> score = cb.literal(0);
        for (SmartSearch.Term term : text.terms()) {
            List<Predicate> other = new ArrayList<>();
            alternatives(cb, doc, term, other);
            CriteriaBuilder.Case<Integer> wordScore = cb.<Integer>selectCase()
                    .when(literally(cb, name, term), 0)
                    .when(literally(cb, doc, term), 1);
            if (!other.isEmpty()) {
                wordScore = wordScore.when(cb.or(other.toArray(Predicate[]::new)), 2);
            }
            if (!term.nearWords().isEmpty()) {
                wordScore = wordScore.when(cb.or(term.nearWords().stream()
                        .map(word -> cb.like(doc, "% " + word + " %")).toArray(Predicate[]::new)), 3);
            }
            wordScore = wordScore.when(fits(cb, item, term), 4);
            score = cb.sum(score, wordScore.otherwise(6));
        }
        List<Order> orders = new ArrayList<>();
        orders.add(cb.asc(score));
        orders.addAll(order(cb, item, filters.sort()));
        return orders;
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
}
