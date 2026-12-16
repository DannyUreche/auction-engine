package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.entity.Subcategory;
import com.DannyU.auction_engine.repository.SubcategoryRepository;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

// The category tree: the main categories (Category) with their groups (level 2) and subcategories (level 3) from
// the subcategories table. The tree is small and read on every search, so it is kept in memory after the first use.
//   - tree(): for the categories menu and the sell form (GET /api/categories/tree)
//   - withDescendants(slug): a group also finds the listings of its subcategories
//   - check(category, id): a listing's subcategory must belong to its category
//   - guess / backfill: listings without a subcategory (older ones, demo data) are placed by words in their name
@Service
@RequiredArgsConstructor
@Slf4j
public class TaxonomyService {

    public record Node(Integer id, String slug, String name, List<Node> children) {
    }

    public record CategoryNode(String code, String label, List<Node> groups) {
    }

    private final SubcategoryRepository subcategoryRepository;
    private final EntityManager entityManager;
    private final PlatformTransactionManager transactionManager;
    private volatile List<Subcategory> all;
    private volatile Map<Integer, Pattern> patterns;

    private List<Subcategory> all() {
        List<Subcategory> list = all;
        if (list == null) {
            list = subcategoryRepository.findByActiveTrueOrderByLevelAscSortOrderAsc();
            patterns = list.stream().filter(s -> s.getKeywords() != null && !s.getKeywords().isBlank())
                    .collect(Collectors.toMap(Subcategory::getId, s -> Pattern.compile(s.getKeywords())));
            all = list;
        }
        return list;
    }

    public List<CategoryNode> tree() {
        List<Subcategory> list = all();
        return Arrays.stream(Category.values()).map(category -> new CategoryNode(category.name(), category.getLabel(),
                list.stream().filter(s -> s.getLevel() == 2 && s.getCategory() == category)
                        .map(group -> new Node(group.getId(), group.getSlug(), group.getName(),
                                list.stream().filter(s -> group.getId().equals(s.getParentId()))
                                        .map(leaf -> new Node(leaf.getId(), leaf.getSlug(), leaf.getName(), List.of())).toList()))
                        .toList())).toList();
    }

    // every active group and subcategory, groups first (cached)
    public List<Subcategory> subcategories() {
        return all();
    }

    public Optional<Subcategory> byId(Integer id) {
        return id == null ? Optional.empty() : all().stream().filter(s -> s.getId().equals(id)).findFirst();
    }

    public Optional<Subcategory> bySlug(String slug) {
        return all().stream().filter(s -> s.getSlug().equals(slug)).findFirst();
    }

    // The subcategory itself and, for a group, all of its subcategories
    public Set<Integer> withDescendants(String slug) {
        Subcategory node = bySlug(slug).orElseThrow(() -> new IllegalArgumentException("Subcategorie necunoscuta: " + slug));
        Set<Integer> ids = new HashSet<>();
        ids.add(node.getId());
        all().stream().filter(s -> node.getId().equals(s.getParentId())).forEach(s -> ids.add(s.getId()));
        return ids;
    }

    // null = none chosen; otherwise it must exist and belong to the category
    public Integer check(Category category, Integer subcategoryId) {
        if (subcategoryId == null) {
            return null;
        }
        Subcategory sub = all().stream().filter(s -> s.getId().equals(subcategoryId)).findFirst()
                .orElseThrow(() -> new IllegalArgumentException("Subcategoria aleasa nu exista."));
        if (sub.getCategory() != category) {
            throw new IllegalArgumentException("Subcategoria aleasa nu face parte din categoria obiectului.");
        }
        return sub.getId();
    }

    // The first subcategory of the category whose keywords appear in the name (in the tree's order)
    public Integer guess(Category category, String name) {
        String text = " " + plain(name) + " ";
        List<Subcategory> list = all();
        for (Subcategory sub : list) {
            Pattern pattern = patterns.get(sub.getId());
            if (sub.getLevel() == 3 && sub.getCategory() == category && pattern != null && pattern.matcher(text).find()) {
                return sub.getId();
            }
        }
        return null;
    }

    // Places the listings that have no subcategory yet (run at startup and after demo data is generated)
    @Transactional
    public int backfill() {
        entityManager.flush(); // the listings saved earlier in this transaction must be in the table
        @SuppressWarnings("unchecked")
        List<Object[]> rows = entityManager.createNativeQuery("SELECT id, category, name FROM items WHERE subcategory_id IS NULL").getResultList();
        List<Object[]> updates = new ArrayList<>();
        for (Object[] row : rows) {
            Category category;
            try {
                category = Category.valueOf(String.valueOf(row[1]));
            } catch (IllegalArgumentException e) {
                continue;
            }
            Integer sub = guess(category, String.valueOf(row[2]));
            if (sub != null) {
                updates.add(new Object[]{sub, ((Number) row[0]).intValue()});
            }
        }
        for (Object[] update : updates) {
            entityManager.createNativeQuery("UPDATE items SET subcategory_id = :sub WHERE id = :id")
                    .setParameter("sub", update[0]).setParameter("id", update[1]).executeUpdate();
        }
        entityManager.clear(); // loaded listings would otherwise write the old (empty) subcategory back
        return updates.size();
    }

    // Once the database can be used: at startup, or when it answers again after the app started without it
    @EventListener(DatabaseStartup.Ready.class)
    @org.springframework.core.annotation.Order(1) // before AttributeService places the characteristics
    public void backfillAtStartup() {
        try {
            // called from inside the class, so @Transactional on backfill() would not apply
            Integer placed = new TransactionTemplate(transactionManager).execute(status -> backfill());
            if (placed != null && placed > 0) {
                log.info("Placed {} listings in subcategories", placed);
            }
        } catch (RuntimeException e) {
            log.warn("Subcategory backfill skipped: {}", e.getMessage());
        }
    }

    static String plain(String text) {
        return Normalizer.normalize(text == null ? "" : text, Normalizer.Form.NFD).replaceAll("\\p{M}", "").toLowerCase(Locale.ROOT);
    }
}
