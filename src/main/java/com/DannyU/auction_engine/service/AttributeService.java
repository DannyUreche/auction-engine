package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.ItemAttribute;
import com.DannyU.auction_engine.entity.Subcategory;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// The characteristics of listings per group / subcategory (V54): which ones a listing may have, checking what a
// seller fills in, and guessing them from the name and description when the seller filled in none (older listings,
// demo data, sellers who skip them). A group's characteristics apply to its subcategories too; a subcategory may
// add its own. The definitions are small and fixed, so they are kept in memory after the first use.
@Service
@RequiredArgsConstructor
@Slf4j
public class AttributeService {

    public static final int MAX_TEXT = 80;

    public enum Kind { SELECT, NUMBER, TEXT }

    public record Option(String value, Pattern pattern) {
    }

    public record Definition(Integer subcategoryId, String key, String label, Kind kind, String unit,
                             BigDecimal min, BigDecimal max, Pattern pattern, List<Option> options) {
        public Optional<String> option(String value) {
            return options.stream().map(Option::value).filter(v -> v.equalsIgnoreCase(value.trim())).findFirst();
        }
    }

    // What the interface needs: the sell form fields and the search filters
    public record AttributeDto(String key, String label, Kind kind, String unit, BigDecimal min, BigDecimal max, List<String> options) {
    }

    private final EntityManager entityManager;
    private final TaxonomyService taxonomyService;
    private final PlatformTransactionManager transactionManager;
    private volatile Map<Integer, List<Definition>> bySubcategory;

    private Map<Integer, List<Definition>> definitions() {
        Map<Integer, List<Definition>> map = bySubcategory;
        if (map == null) {
            Map<Integer, List<Option>> options = new HashMap<>();
            for (Object[] row : rows("SELECT definition_id, value, pattern FROM attribute_options ORDER BY definition_id, sort_order, id")) {
                options.computeIfAbsent(((Number) row[0]).intValue(), id -> new ArrayList<>())
                        .add(new Option((String) row[1], compile((String) row[2])));
            }
            map = new HashMap<>();
            for (Object[] row : rows("SELECT id, subcategory_id, attr_key, label, kind, unit, min_value, max_value, pattern "
                    + "FROM attribute_definitions ORDER BY subcategory_id, sort_order, id")) {
                Integer sub = ((Number) row[1]).intValue();
                map.computeIfAbsent(sub, id -> new ArrayList<>()).add(new Definition(sub, (String) row[2], (String) row[3],
                        Kind.valueOf((String) row[4]), (String) row[5], (BigDecimal) row[6], (BigDecimal) row[7],
                        compile((String) row[8]), List.copyOf(options.getOrDefault(((Number) row[0]).intValue(), List.of()))));
            }
            bySubcategory = map;
        }
        return map;
    }

    @SuppressWarnings("unchecked")
    private List<Object[]> rows(String sql) {
        return entityManager.createNativeQuery(sql).getResultList();
    }

    private static Pattern compile(String regex) {
        return regex == null || regex.isBlank() ? null : Pattern.compile(regex);
    }

    // The characteristics of a group or subcategory: the group's first, then the subcategory's own
    public List<Definition> forSubcategory(Integer subcategoryId) {
        Optional<Subcategory> node = taxonomyService.byId(subcategoryId);
        if (node.isEmpty()) {
            return List.of();
        }
        List<Definition> list = new ArrayList<>();
        if (node.get().getParentId() != null) {
            list.addAll(definitions().getOrDefault(node.get().getParentId(), List.of()));
        }
        list.addAll(definitions().getOrDefault(subcategoryId, List.of()));
        return list;
    }

    public List<Definition> forSlug(String slug) {
        return taxonomyService.bySlug(slug).map(node -> forSubcategory(node.getId())).orElse(List.of());
    }

    public List<AttributeDto> describe(String slug) {
        if (taxonomyService.bySlug(slug).isEmpty()) {
            throw new IllegalArgumentException("Subcategorie necunoscuta: " + slug);
        }
        return forSlug(slug).stream().map(d -> new AttributeDto(d.key(), d.label(), d.kind(), d.unit(), d.min(), d.max(),
                d.options().stream().map(Option::value).toList())).toList();
    }

    // What the seller filled in, checked: unknown characteristics and values outside the list / range are refused,
    // empty fields are skipped. Values are stored the way the list writes them ("128 GB", not "128gb").
    public List<ItemAttribute> check(Integer subcategoryId, Map<String, String> input) {
        if (input == null || input.isEmpty()) {
            return List.of();
        }
        Map<String, Definition> allowed = new LinkedHashMap<>();
        forSubcategory(subcategoryId).forEach(d -> allowed.put(d.key(), d));
        List<ItemAttribute> result = new ArrayList<>();
        for (Map.Entry<String, String> entry : input.entrySet()) {
            String raw = entry.getValue() == null ? "" : entry.getValue().trim();
            if (raw.isEmpty()) {
                continue;
            }
            Definition definition = allowed.get(entry.getKey());
            if (definition == null) {
                throw new IllegalArgumentException(subcategoryId == null
                        ? "Alege intai subcategoria, apoi caracteristicile."
                        : "Caracteristica necunoscuta pentru aceasta subcategorie: " + entry.getKey());
            }
            result.add(switch (definition.kind()) {
                case SELECT -> new ItemAttribute(definition.key(), definition.option(raw).orElseThrow(() ->
                        new IllegalArgumentException(definition.label() + ": alege una din valorile din lista.")), null);
                case NUMBER -> {
                    BigDecimal number = parseNumber(raw);
                    if (number == null || !inRange(definition, number)) {
                        throw new IllegalArgumentException(definition.label() + " trebuie sa fie un numar intre "
                                + plainNumber(definition.min()) + " si " + plainNumber(definition.max()) + ".");
                    }
                    yield new ItemAttribute(definition.key(), plainNumber(number), number);
                }
                case TEXT -> {
                    if (raw.length() > MAX_TEXT) {
                        throw new IllegalArgumentException(definition.label() + " poate avea maxim " + MAX_TEXT + " de caractere.");
                    }
                    yield new ItemAttribute(definition.key(), raw, null);
                }
            });
        }
        return result;
    }

    // The characteristics a listing keeps after its subcategory changed and the seller sent none: the still valid ones
    public List<ItemAttribute> keepValid(Integer subcategoryId, List<ItemAttribute> current) {
        Map<String, Definition> allowed = new LinkedHashMap<>();
        forSubcategory(subcategoryId).forEach(d -> allowed.put(d.key(), d));
        return current.stream().filter(attribute -> {
            Definition definition = allowed.get(attribute.getAttrKey());
            return definition != null && (definition.kind() != Kind.SELECT || definition.option(attribute.getValue()).isPresent())
                    && (definition.kind() != Kind.NUMBER || (attribute.getNum() != null && inRange(definition, attribute.getNum())));
        }).toList();
    }

    // Guessed from the name and description: the first matching value of each list (longer values first, so
    // "ca nou" wins over "nou") and numbers that a pattern finds within the allowed range
    public List<ItemAttribute> guess(Integer subcategoryId, String name, String description) {
        String text = " " + TaxonomyService.plain(name) + " \n " + TaxonomyService.plain(description) + " ";
        List<ItemAttribute> result = new ArrayList<>();
        for (Definition definition : forSubcategory(subcategoryId)) {
            if (definition.kind() == Kind.SELECT) {
                definition.options().stream().filter(o -> o.pattern() != null)
                        .sorted((a, b) -> b.value().length() - a.value().length())
                        .filter(o -> o.pattern().matcher(text).find()).findFirst()
                        .ifPresent(o -> result.add(new ItemAttribute(definition.key(), o.value(), null)));
            } else if (definition.kind() == Kind.NUMBER && definition.pattern() != null) {
                Matcher matcher = definition.pattern().matcher(text);
                while (matcher.find()) {
                    BigDecimal number = parseNumber(matcher.group(1));
                    if (number != null && inRange(definition, number)) {
                        result.add(new ItemAttribute(definition.key(), plainNumber(number), number));
                        break;
                    }
                }
            }
        }
        return result;
    }

    // Listings that have a subcategory but no characteristics get the guessed ones (at startup and after demo data)
    @Transactional
    public int backfill() {
        entityManager.flush();
        List<Object[]> items = rows("SELECT i.id, i.subcategory_id, i.name, i.description FROM items i WHERE i.subcategory_id IS NOT NULL "
                + "AND NOT EXISTS (SELECT 1 FROM item_attributes a WHERE a.item_id = i.id)");
        int placed = 0;
        for (Object[] row : items) {
            List<ItemAttribute> guessed = guess(((Number) row[1]).intValue(), (String) row[2], (String) row[3]);
            for (ItemAttribute attribute : guessed) {
                entityManager.createNativeQuery("INSERT INTO item_attributes (item_id, attr_key, value, num) VALUES (:item, :key, :value, :num) "
                                + "ON CONFLICT DO NOTHING")
                        .setParameter("item", ((Number) row[0]).intValue()).setParameter("key", attribute.getAttrKey())
                        .setParameter("value", attribute.getValue()).setParameter("num", attribute.getNum()).executeUpdate();
            }
            placed += guessed.isEmpty() ? 0 : 1;
        }
        entityManager.clear(); // loaded listings would otherwise write their old (empty) characteristics back
        return placed;
    }

    @EventListener(ApplicationReadyEvent.class)
    @Order(2) // after TaxonomyService placed the listings in subcategories
    public void backfillAtStartup() {
        try {
            Integer placed = new TransactionTemplate(transactionManager).execute(status -> backfill());
            if (placed != null && placed > 0) {
                log.info("Guessed the characteristics of {} listings", placed);
            }
        } catch (RuntimeException e) {
            log.warn("Characteristics backfill skipped: {}", e.getMessage());
        }
    }

    static boolean inRange(Definition definition, BigDecimal number) {
        return (definition.min() == null || number.compareTo(definition.min()) >= 0)
                && (definition.max() == null || number.compareTo(definition.max()) <= 0);
    }

    // "1.250.000" -> 1250000, "55,5" -> 55.5, "2 018" -> 2018; null when it is not a number
    public static BigDecimal parseNumber(String raw) {
        String text = raw.trim().replace(" ", "").replace("Â ", "");
        if (text.matches("\\d{1,3}(\\.\\d{3})+")) {
            text = text.replace(".", "");
        }
        text = text.replace(',', '.');
        try {
            BigDecimal number = new BigDecimal(text);
            return number.scale() > 2 ? null : number;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    static String plainNumber(BigDecimal number) {
        return number == null ? "" : number.stripTrailingZeros().toPlainString();
    }
}
