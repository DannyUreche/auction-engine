package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.Notification;
import com.DannyU.auction_engine.entity.SavedAlert;
import com.DannyU.auction_engine.entity.SellerFollow;
import com.DannyU.auction_engine.repository.SellerFollowRepository;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.SavedAlertRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;
import java.util.regex.Pattern;

// Saved searches ("alerts"): every filter of the search page with a name. When an auction opens (created, or a
// scheduled one starts) the owners of the matching searches that have notifications on get one (bell, push; one per
// user even if several of their searches match). "Matching" = the auction is among that search's results, checked
// by the same database search as the page (ItemSearchService), so a saved search finds exactly what it showed.
@Service
@RequiredArgsConstructor
public class AlertService {

    public static final int MAX_ALERTS = 10;

    // the page parameters a saved search keeps; the criteria are all but cur and sort
    private static final Set<String> KEYS = Set.of("q", "cat", "sub", "type", "county", "min", "max", "cur", "sort");
    private static final Set<String> SORTS = Set.of("ending", "newest", "oldest", "price-asc", "price-desc");
    private static final Pattern ATTRIBUTE = Pattern.compile("a\\.[a-z0-9_]{1,40}(\\.(min|max))?");
    private static final Pattern CURRENCY = Pattern.compile("[A-Z]{3}");

    private final SavedAlertRepository savedAlertRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final SellerFollowRepository sellerFollowRepository;
    private final ItemSearchService itemSearchService;
    private final ExchangeRateService exchangeRateService;

    // matches: how many active auctions the search finds now
    public record SavedSearch(Integer id, String name, Map<String, String> filters, boolean notifications, LocalDateTime createdAt,
                              long matches) {
    }

    @Transactional(readOnly = true)
    public List<SavedSearch> list(String username) {
        return savedAlertRepository.findByUserUsernameOrderByCreatedAtDesc(username).stream()
                .map(alert -> new SavedSearch(alert.getId(), alert.getName(), alert.getFilters(), alert.isNotifications(),
                        alert.getCreatedAt(), matches(alert)))
                .toList();
    }

    private long matches(SavedAlert alert) {
        try {
            return itemSearchService.count(filters(alert.getFilters()));
        } catch (IllegalArgumentException e) {
            return 0; // a subcategory that no longer exists
        }
    }

    @Transactional
    public SavedAlert create(String username, String name, Map<String, String> filters, Boolean notifications) {
        Map<String, String> clean = clean(filters);
        ItemSearchService.Filters search = filters(clean); // unknown category / subcategory / county -> 400
        if (search.min() != null && search.max() != null && search.min().compareTo(search.max()) > 0) {
            throw new IllegalArgumentException("Pretul minim nu poate fi mai mare decat pretul maxim!");
        }
        if (clean.keySet().stream().noneMatch(key -> !key.equals("cur") && !key.equals("sort"))) {
            throw new IllegalArgumentException("Alege cel putin un filtru (text, categorie, pret...) ca sa salvezi cautarea!");
        }
        List<SavedAlert> mine = savedAlertRepository.findByUserUsernameOrderByCreatedAtDesc(username);
        if (mine.stream().anyMatch(alert -> alert.getFilters().equals(clean))) {
            throw new IllegalArgumentException("Ai salvat deja aceasta cautare!");
        }
        if (mine.size() >= MAX_ALERTS) {
            throw new IllegalArgumentException("Poti avea maxim " + MAX_ALERTS + " cautari salvate. Sterge una ca sa adaugi alta.");
        }
        User user = userRepository.findByUsername(username)
                .orElseThrow(() -> new IllegalArgumentException("Utilizatorul nu a fost gasit!"));
        SavedAlert alert = new SavedAlert();
        alert.setUser(user);
        alert.setName(name(name));
        alert.setFilters(clean);
        alert.setNotifications(notifications == null || notifications);
        return savedAlertRepository.save(alert);
    }

    // Rename it or turn its notifications on/off (null = unchanged)
    @Transactional
    public SavedAlert update(Integer id, String username, String name, Boolean notifications) {
        SavedAlert alert = own(id, username);
        if (name != null) {
            alert.setName(name(name));
        }
        if (notifications != null) {
            alert.setNotifications(notifications);
        }
        return alert;
    }

    @Transactional
    public void delete(Integer id, String username) {
        savedAlertRepository.delete(own(id, username));
    }

    private SavedAlert own(Integer id, String username) {
        return savedAlertRepository.findById(id)
                .filter(found -> found.getUser().getUsername().equals(username))
                .orElseThrow(() -> new IllegalArgumentException("Cautarea salvata nu a fost gasita!"));
    }

    private static String name(String name) {
        String text = name == null ? "" : name.trim();
        if (text.length() > 80) {
            throw new IllegalArgumentException("Numele cautarii poate avea maxim 80 de caractere!");
        }
        return text.isEmpty() ? "Cautare salvata" : text;
    }

    // Keeps the known parameters, trimmed and without empty ones; the characteristics only with a subcategory
    static Map<String, String> clean(Map<String, String> filters) {
        if (filters == null) {
            filters = Map.of();
        }
        if (filters.size() > 40) {
            throw new IllegalArgumentException("Prea multe filtre!");
        }
        Map<String, String> clean = new TreeMap<>();
        filters.forEach((key, raw) -> {
            String value = raw == null ? "" : raw.trim();
            if (value.isEmpty() || !(KEYS.contains(key) || ATTRIBUTE.matcher(key).matches())) {
                return;
            }
            if (value.length() > (key.equals("q") ? 100 : 300)) {
                throw new IllegalArgumentException(key.equals("q") ? "Textul cautarii poate avea maxim 100 de caractere!" : "Filtru prea lung!");
            }
            switch (key) {
                case "type" -> {
                    Set<String> types = new LinkedHashSet<>();
                    for (String type : value.split(",")) {
                        if (ItemSearchService.TYPES.contains(type.trim())) {
                            types.add(type.trim());
                        }
                    }
                    value = String.join(",", types);
                }
                case "cur" -> value = CURRENCY.matcher(value.toUpperCase()).matches() ? value.toUpperCase() : "";
                case "sort" -> value = SORTS.contains(value) ? value : "";
                case "county" -> value = com.DannyU.auction_engine.entity.Counties.canonical(value);
                default -> { }
            }
            if (!value.isEmpty()) {
                clean.put(key, value);
            }
        });
        if (!clean.containsKey("sub")) {
            clean.keySet().removeIf(key -> key.startsWith("a."));
        }
        return clean;
    }

    // The search behind the saved parameters; prices typed in another currency are converted to RON at today's rate
    // (BNR, else the ECB) like the page does - a bound with no rate is left out
    private ItemSearchService.Filters filters(Map<String, String> saved) {
        Map<String, String> params = new TreeMap<>(saved);
        String currency = params.remove("cur");
        if (currency != null && !currency.equals("RON")) {
            for (String bound : List.of("min", "max")) {
                String value = params.remove(bound);
                if (value == null) {
                    continue;
                }
                BigDecimal amount;
                try {
                    amount = new BigDecimal(value);
                } catch (NumberFormatException e) {
                    throw new IllegalArgumentException("Pret invalid: " + value);
                }
                exchangeRateService.convert(amount, currency, "RON")
                        .map(ron -> ron.setScale(0, bound.equals("min") ? RoundingMode.FLOOR : RoundingMode.CEILING))
                        .ifPresent(ron -> params.put(bound, ron.toPlainString()));
            }
        }
        return itemSearchService.parse(params).filters();
    }

    // Called when an auction opens for bids: first the seller's followers, then the matching saved searches
    // (one notification per user even if they follow the seller and an alert matches too)
    @Transactional
    public void auctionOpened(Item item) {
        Set<Integer> notified = new HashSet<>();
        for (SellerFollow follow : sellerFollowRepository.findBySeller_Id(item.getSeller().getId())) {
            User follower = follow.getFollower();
            if (!follower.isBlocked() && notified.add(follower.getId())) {
                notificationService.notify(follower, Notification.Type.NEW_LISTING, item,
                        item.getSeller().getUsername() + " a pus la licitatie \"" + item.getName() + "\"");
            }
        }
        for (SavedAlert alert : savedAlertRepository.findByNotificationsTrue()) {
            User user = alert.getUser();
            if (user.getId().equals(item.getSeller().getId()) || user.isBlocked() || notified.contains(user.getId())
                    || !matches(alert, item)) {
                continue;
            }
            notified.add(user.getId());
            notificationService.notify(user, Notification.Type.ALERT, item,
                    "Cautarea ta \u201e" + alert.getName() + "\u201d: a aparut \"" + item.getName() + "\" ("
                            + item.getCurrentPrice().stripTrailingZeros().toPlainString() + " RON)");
        }
    }

    private boolean matches(SavedAlert alert, Item item) {
        try {
            return itemSearchService.matches(filters(alert.getFilters()), item.getId());
        } catch (IllegalArgumentException e) {
            return false; // a subcategory that no longer exists
        }
    }
}
