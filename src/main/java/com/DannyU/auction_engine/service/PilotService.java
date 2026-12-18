package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.AppSetting;
import com.DannyU.auction_engine.repository.AppSettingRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

// Pilot with real users: feedback from any page, and the numbers an admin needs to judge the pilot since its start
// date (app_settings "pilot_start"): new and active users, activity, the funnel registered -> bid -> won ->
// order completed, daily active users and the feedback itself. Active = did something (bid, listed, wrote).
@Service
@RequiredArgsConstructor
public class PilotService {

    static final String START_SETTING = "pilot_start";
    static final Set<String> KINDS = Set.of("BUG", "IDEA", "PRAISE", "OTHER");
    static final int MAX_PER_MINUTE = 5;
    // Site-wide ceiling: the per-key limit above is keyed by IP, which X-Forwarded-For lets a script invent for every
    // request, so without it one script could fill the free database (1 GB) with messages
    static final int MAX_PER_HOUR_TOTAL = 120;
    private final Deque<Long> allRecent = new ArrayDeque<>();
    // Demo accounts and load-test bots are not pilot users (SQL on the alias u = users)
    static final String REAL_USER = "u.username NOT LIKE 'demo\\_%' AND u.username NOT LIKE 'load\\_%'";

    private final EntityManager entityManager;
    private final AppSettingRepository appSettingRepository;
    private final UserRepository userRepository;
    private final Map<String, Deque<Long>> recent = new ConcurrentHashMap<>();

    public record FeedbackRow(Integer id, String username, String kind, Integer rating, String message, String path, String browser,
                              String status, LocalDateTime createdAt) {
    }

    public record DayCount(LocalDate day, long activeUsers, long bids) {
    }

    public record Pilot(LocalDate start, long days, long newUsers, long activeUsers, long returningUsers, long itemsListed, long bids,
                        long sold, long ordersCompleted, Map<String, Long> funnel, List<DayCount> daily, long feedbackCount,
                        Double averageRating, Map<String, Long> feedbackByKind, List<FeedbackRow> feedback) {
    }

    // ---------- Feedback ----------

    @Transactional
    public void submit(String username, String client, String kind, Integer rating, String message, String path, String userAgent) {
        checkRate(username != null ? username : client);
        String cleanKind = kind == null ? "OTHER" : kind.trim().toUpperCase();
        if (!KINDS.contains(cleanKind)) {
            cleanKind = "OTHER";
        }
        String text = message == null ? "" : message.trim();
        if (text.length() < 3 || text.length() > 2000) {
            throw new IllegalArgumentException("Scrie mesajul (3-2000 de caractere).");
        }
        if (rating != null && (rating < 1 || rating > 5)) {
            throw new IllegalArgumentException("Nota trebuie sa fie intre 1 si 5.");
        }
        Integer userId = username == null ? null : userRepository.findByUsername(username).map(u -> u.getId()).orElse(null);
        entityManager.createNativeQuery("""
                        INSERT INTO feedback (user_id, kind, rating, message, path, browser)
                        VALUES (:user, :kind, :rating, :message, :path, :browser)""")
                .setParameter("user", userId)
                .setParameter("kind", cleanKind)
                .setParameter("rating", rating)
                .setParameter("message", text)
                .setParameter("path", sitePath(path))
                .setParameter("browser", browser(userAgent))
                .executeUpdate();
    }

    @Transactional
    public void setDone(Integer id, boolean done) {
        int changed = entityManager.createNativeQuery("UPDATE feedback SET status = :status WHERE id = :id")
                .setParameter("status", done ? "DONE" : "NEW").setParameter("id", id).executeUpdate();
        if (changed == 0) {
            throw new IllegalArgumentException("Feedback-ul nu a fost gasit!");
        }
    }

    // ---------- Pilot dashboard ----------

    @Transactional
    public LocalDate setStart(LocalDate start) {
        if (start == null || start.isAfter(LocalDate.now())) {
            throw new IllegalArgumentException("Alege o data de inceput din trecut sau de azi.");
        }
        AppSetting setting = appSettingRepository.findById(START_SETTING).orElseGet(AppSetting::new);
        setting.setKey(START_SETTING);
        setting.setValue(start.toString());
        appSettingRepository.save(setting);
        return start;
    }

    LocalDate start() {
        return appSettingRepository.findById(START_SETTING).map(s -> LocalDate.parse(s.getValue())).orElse(LocalDate.now().minusDays(6));
    }

    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public Pilot pilot() {
        LocalDate start = start();
        LocalDateTime since = start.atStartOfDay();
        // Who did what since the start: one row per (user, day, action)
        String activity = "SELECT a.* FROM (" + """
                SELECT bidder_id AS user_id, CAST(created_at AS date) AS day, 'BID' AS action FROM bids WHERE created_at >= :since AND automatic = FALSE
                UNION ALL SELECT seller_id, CAST(COALESCE(start_time, end_time) AS date), 'LIST' FROM items WHERE COALESCE(start_time, end_time) >= :since
                UNION ALL SELECT sender_id, CAST(created_at AS date), 'MESSAGE' FROM messages WHERE created_at >= :since
                UNION ALL SELECT author_id, CAST(created_at AS date), 'QUESTION' FROM questions WHERE created_at >= :since
                UNION ALL SELECT author_id, CAST(created_at AS date), 'COMMENT' FROM live_comments WHERE created_at >= :since""" + ") a JOIN users u ON u.id = a.user_id WHERE " + REAL_USER;
        long active = count("SELECT COUNT(DISTINCT a.user_id) FROM (" + activity + ") a", since);
        long returning = count("SELECT COUNT(*) FROM (SELECT a.user_id FROM (" + activity + ") a GROUP BY a.user_id HAVING COUNT(DISTINCT a.day) >= 2) r", since);
        long newUsers = count("SELECT COUNT(*) FROM users u WHERE u.created_at >= :since AND " + REAL_USER, since);

        Map<String, Long> funnel = new LinkedHashMap<>();
        String newUserIds = "SELECT u.id FROM users u WHERE u.created_at >= :since AND " + REAL_USER;
        funnel.put("Cont nou", newUsers);
        funnel.put("A licitat", count("SELECT COUNT(DISTINCT bidder_id) FROM bids WHERE bidder_id IN (" + newUserIds + ")", since));
        funnel.put("A castigat", count("SELECT COUNT(DISTINCT buyer_id) FROM orders WHERE buyer_id IN (" + newUserIds + ")", since));
        funnel.put("Comanda finalizata", count("SELECT COUNT(DISTINCT buyer_id) FROM orders WHERE status = 'COMPLETED' AND buyer_id IN (" + newUserIds + ")", since));

        List<DayCount> daily = new ArrayList<>();
        List<Object[]> rows = entityManager.createNativeQuery("""
                        SELECT a.day, COUNT(DISTINCT a.user_id), COUNT(*) FILTER (WHERE a.action = 'BID')
                        FROM (""" + activity + ") a GROUP BY a.day")
                .setParameter("since", since).getResultList();
        Map<LocalDate, Object[]> byDay = new LinkedHashMap<>();
        rows.forEach(r -> byDay.put(LocalDate.parse(r[0].toString()), r));
        for (LocalDate day = start; !day.isAfter(LocalDate.now()) && daily.size() < 60; day = day.plusDays(1)) {
            Object[] r = byDay.get(day);
            daily.add(new DayCount(day, r == null ? 0 : ((Number) r[1]).longValue(), r == null ? 0 : ((Number) r[2]).longValue()));
        }

        List<FeedbackRow> feedback = ((List<Object[]>) entityManager.createNativeQuery("""
                        SELECT f.id, u.username, f.kind, f.rating, f.message, f.path, f.browser, f.status, f.created_at
                        FROM feedback f LEFT JOIN users u ON u.id = f.user_id
                        WHERE f.created_at >= :since ORDER BY f.status = 'DONE', f.created_at DESC LIMIT 200""")
                .setParameter("since", since).getResultList()).stream()
                .map(r -> new FeedbackRow(((Number) r[0]).intValue(), (String) r[1], (String) r[2], r[3] == null ? null : ((Number) r[3]).intValue(),
                        (String) r[4], (String) r[5], (String) r[6], (String) r[7], toTime(r[8])))
                .toList();
        Map<String, Long> byKind = new LinkedHashMap<>();
        for (String kind : List.of("BUG", "IDEA", "PRAISE", "OTHER")) {
            byKind.put(kind, feedback.stream().filter(f -> f.kind().equals(kind)).count());
        }
        Double rating = feedback.stream().filter(f -> f.rating() != null).mapToInt(FeedbackRow::rating).average().stream()
                .mapToObj(avg -> Math.round(avg * 10) / 10.0).findFirst().orElse(null);

        return new Pilot(start, java.time.temporal.ChronoUnit.DAYS.between(start, LocalDate.now()) + 1, newUsers, active, returning,
                count("SELECT COUNT(*) FROM items i JOIN users u ON u.id = i.seller_id WHERE COALESCE(i.start_time, i.end_time) >= :since AND " + REAL_USER, since),
                count("SELECT COUNT(*) FROM bids b JOIN users u ON u.id = b.bidder_id WHERE b.created_at >= :since AND b.automatic = FALSE AND " + REAL_USER, since),
                count("SELECT COUNT(*) FROM orders o JOIN users u ON u.id = o.buyer_id WHERE o.created_at >= :since AND " + REAL_USER, since),
                count("SELECT COUNT(*) FROM orders o JOIN users u ON u.id = o.buyer_id WHERE o.status = 'COMPLETED' AND o.created_at >= :since AND " + REAL_USER, since),
                funnel, daily, feedback.size(), rating, byKind, feedback);
    }

    // ---------- Helpers ----------

    private long count(String sql, LocalDateTime since) {
        return ((Number) entityManager.createNativeQuery(sql).setParameter("since", since).getSingleResult()).longValue();
    }

    private void checkRate(String key) {
        long now = System.currentTimeMillis();
        Deque<Long> times = recent.computeIfAbsent(key == null ? "?" : key, k -> new ArrayDeque<>());
        synchronized (times) {
            while (!times.isEmpty() && now - times.peekFirst() > 60_000) {
                times.pollFirst();
            }
            if (times.size() >= MAX_PER_MINUTE) {
                throw new IllegalArgumentException("Ai trimis mai multe mesaje in ultimul minut. Incearca putin mai tarziu.");
            }
            times.addLast(now);
        }
        synchronized (allRecent) {
            while (!allRecent.isEmpty() && now - allRecent.peekFirst() > 3_600_000) {
                allRecent.pollFirst();
            }
            if (allRecent.size() >= MAX_PER_HOUR_TOTAL) {
                throw new IllegalArgumentException("Primim foarte multe mesaje acum. Incearca din nou peste putin timp.");
            }
            allRecent.addLast(now);
        }
    }

    // Only the browser and system family (e.g. "Chrome / Android"), not the full user agent
    static String browser(String userAgent) {
        if (userAgent == null) {
            return null;
        }
        String browser = userAgent.contains("Edg/") ? "Edge" : userAgent.contains("Firefox/") ? "Firefox"
                : userAgent.contains("Chrome/") ? "Chrome" : userAgent.contains("Safari/") ? "Safari" : "Alt browser";
        String system = userAgent.contains("Android") ? "Android" : userAgent.contains("iPhone") || userAgent.contains("iPad") ? "iOS"
                : userAgent.contains("Windows") ? "Windows" : userAgent.contains("Mac OS") ? "macOS" : userAgent.contains("Linux") ? "Linux" : "alt sistem";
        return browser + " / " + system;
    }

    // Only a path on this site: the admin page shows it as a link, so it must not lead to another site
    static String sitePath(String path) {
        String value = path == null ? "" : path.trim();
        boolean internal = value.startsWith("/") && !value.startsWith("//") && !value.contains("\\") && !value.contains("://");
        return internal ? trim(value, 200) : "/";
    }

    private static String trim(String text, int max) {
        String value = text.trim();
        return value.length() > max ? value.substring(0, max) : value;
    }

    private static LocalDateTime toTime(Object value) {
        return value instanceof java.sql.Timestamp ts ? ts.toLocalDateTime() : (LocalDateTime) value;
    }

    // The feedback limiter is keyed by user or IP (public endpoint): drop the quiet keys
    @org.springframework.scheduling.annotation.Scheduled(fixedRate = 300_000)
    public void forgetQuietSenders() {
        RateWindows.forgetIdle(recent, 60_000);
    }
}
