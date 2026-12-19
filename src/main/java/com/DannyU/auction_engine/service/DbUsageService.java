package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.repository.UserRepository;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

// Watches the free database's two monthly allowances (Neon free plan, 2026-12: 5 GB of network transfer out of the
// database and 100 CU-hours of compute; over either one the database stops until the next month, which took the
// site down on 2026-12-13):
//   - transfer: the bytes the app receives from the database, counted on its sockets (DbTraffic), per day and source,
//     stored in db_traffic;
//   - compute: Neon bills the hours the database is awake; it falls asleep 5 minutes after the last query, so the app
//     estimates the awake time from its own traffic (db_awake), at the smallest compute size (0.25 CU).
// Both are only what this app sees: backups (pg_dump) and the Neon console count too. With NEON_API_KEY and
// NEON_PROJECT_ID the admin page also shows Neon's own numbers. Admins get an email when a meter passes 50%, 75% and
// 90% of the month, or when the pace of the month would use it all up.
// Nothing here may keep the database awake: the counters are stored only while it is awake anyway (or every 6 hours).
@Slf4j
@Service
public class DbUsageService {

    static final long IDLE_MILLIS = 5 * 60_000;             // Neon's free plan sleeps after 5 idle minutes
    static final long VISITOR_WINDOW_MILLIS = 60_000;        // a visitor's request used it this recently
    static final long RECENT_MILLIS = 30_000;                // it answered this recently: certainly awake right now
    static final long STORE_EVERY_MILLIS = 5 * 60_000;
    static final long MAX_UNSTORED_MILLIS = 6 * 3_600_000L;
    static final int[] THRESHOLDS = {50, 75, 90};

    public enum Level { OK, WATCH, WARNING, CRITICAL }

    public record Meter(double used, double budget, double percent, double projected, double projectedPercent) {
    }

    public record Neon(Long transferBytes, Double computeHours, Double activeHours, Long storageBytes, String periodEnd, String error) {
    }

    // storage: null until the size was measured once (it is read while the database is awake anyway)
    public record Usage(String month, Level level, Meter transfer, Meter compute, Meter storage, long awakeSeconds,
                        List<String> warnings, Neon neon, boolean measuredOnly) {
    }

    public record Day(LocalDate day, long bytesIn, long bytesOut, long awakeSeconds) {
    }

    public record Source(String source, long bytesIn, long bytesOut, long calls) {
    }

    public record Table(String name, long bytes, long rows) {
    }

    public record Storage(long databaseBytes, long limitBytes, List<Table> tables) {
    }

    public record Report(Usage usage, List<Day> days, List<Source> month, List<Source> today, Storage storage,
                         LocalDateTime measuredSince) {
    }

    private final JdbcTemplate jdbc;
    private final AdminAccess adminAccess;
    private final UserRepository userRepository;
    private final EmailService emailService;
    private final RestClient neonClient = RestClient.builder().baseUrl("https://console.neon.tech/api/v2")
            .requestFactory(com.DannyU.auction_engine.config.HttpClients.factory()).build();

    @Value("${app.db.transfer-budget-mb:5000}")
    private long transferBudgetMb = 5000;
    @Value("${app.db.compute-budget-cu-hours:100}")
    private double computeBudget = 100;
    @Value("${app.db.min-cu:0.25}")
    private double minCu = 0.25;
    @Value("${app.db.storage-limit-mb:1024}")
    private long storageLimitMb = 1024;
    // Off in the tests: they share the local database with the running app
    @Value("${app.db.usage-store-enabled:true}")
    private boolean storeEnabled = true;
    @Value("${app.db.neon-api-key:}")
    private String neonApiKey = "";
    @Value("${app.db.neon-project-id:}")
    private String neonProjectId = "";

    private final LocalDateTime startedAt = LocalDateTime.now(ZoneOffset.UTC);
    private long lastStoredAt = System.currentTimeMillis();

    // awake time not stored yet, and where the counting stands
    private long awakeUnstoredMillis;
    private long trackedAt = System.currentTimeMillis();
    private long seenActivity;

    // this month's stored totals (loaded once per month, then kept up to date by store())
    private YearMonth loadedMonth;
    private long monthIn;
    private long monthOut;
    private long monthAwakeSeconds;

    private volatile Neon neon;
    // the database's size, measured at most twice a day (-1 = not yet)
    private volatile long storageBytes = -1;
    private volatile long storageCheckedAt;
    private volatile Level lastLevel = Level.OK;
    private volatile double lastTransferPercent;
    private volatile long levelAt;
    private String alertsMonth;
    private Map<String, Integer> alertsSent = Map.of();
    private volatile long neonFetchedAt;
    private final DatabaseStartup startup;

    public DbUsageService(JdbcTemplate jdbc, AdminAccess adminAccess, UserRepository userRepository, EmailService emailService,
                          DatabaseStartup startup) {
        this.jdbc = jdbc;
        this.startup = startup;
        this.adminAccess = adminAccess;
        this.userRepository = userRepository;
        this.emailService = emailService;
    }

    // ---------- Is the database awake? ----------

    // A visitor's request used the database in the last minute: it is awake anyway, so background work that can wait
    // (Dutch prices, cleanups, saving the exchange rates) may run now without costing extra compute time. Short on
    // purpose: each job run restarts Neon's 5 idle minutes, so a long window would keep it awake longer after a visit.
    public boolean visitorsActive() {
        return System.currentTimeMillis() - DbTraffic.lastVisitorAt() < VISITOR_WINDOW_MILLIS;
    }

    // The database answered in the last 30 s (whoever asked): writing now keeps it awake at most 30 s longer than it
    // would stay anyway. Our own writes don't make this a loop: each writer waits minutes between its writes.
    public boolean recentlyUsed() {
        return System.currentTimeMillis() - DbTraffic.lastReceivedAt() < RECENT_MILLIS;
    }

    // The latest level of the month's usage, worked out again at most every 5 minutes from what is in memory (and
    // Neon's API when configured), so the background jobs can ask it every 15 s for free
    public Level currentLevel() {
        long now = System.currentTimeMillis();
        if (now - levelAt > 5 * 60_000) {
            levelAt = now;
            try {
                Usage usage = usage();
                lastLevel = usage.level();
                lastTransferPercent = usage.transfer().percent();
            } catch (RuntimeException e) {
                log.debug("Usage level not worked out: {}", e.getMessage());
            }
        }
        return lastLevel;
    }

    // The share of the month's transfer already used, from the same memory as currentLevel (DbEconomy asks it often)
    public double transferPercent() {
        currentLevel();
        return lastTransferPercent;
    }

    // ---------- Awake time (memory only, every 15 s) ----------

    @Scheduled(fixedRate = 15_000)
    public synchronized void trackAwake() {
        long now = System.currentTimeMillis();
        awakeUnstoredMillis += awakeBetween(trackedAt, now, seenActivity, DbTraffic.lastReceivedAt());
        seenActivity = DbTraffic.lastReceivedAt();
        trackedAt = now;
    }

    // How long the database was awake between two moments: it stays awake until IDLE_MILLIS after its last answer.
    // previousActivity = its last answer as seen at `from`, lastActivity = its last answer now (0 = never)
    static long awakeBetween(long from, long to, long previousActivity, long lastActivity) {
        if (lastActivity <= 0 || to <= from) {
            return 0;
        }
        long start;
        if (previousActivity > 0 && previousActivity + IDLE_MILLIS > from) {
            start = from; // already awake
        } else if (lastActivity > from) {
            start = lastActivity; // woke up in between (only the latest answer is known: a slight underestimate)
        } else {
            return 0; // asleep the whole time
        }
        long end = Math.min(to, lastActivity + IDLE_MILLIS);
        return Math.max(0, end - start);
    }

    // ---------- Storing the counters ----------

    // Checked every 15 s (memory only) so a write can follow a visitor's query closely
    @Scheduled(fixedDelay = 15_000, initialDelay = 60_000)
    public void maybeStore() {
        if (!storeEnabled || !startup.ready()) {
            return;
        }
        long now = System.currentTimeMillis();
        boolean piggyback = now - lastStoredAt >= STORE_EVERY_MILLIS && recentlyUsed();
        if (piggyback || now - lastStoredAt >= MAX_UNSTORED_MILLIS) {
            store();
            checkAlerts();
        }
    }

    // Before the app stops (a deploy): keep what was counted since the last store
    @PreDestroy
    public void storeOnShutdown() {
        if (storeEnabled && startup.ready()) {
            trackAwake();
            store();
        }
    }

    public synchronized void store() {
        lastStoredAt = System.currentTimeMillis();
        Map<String, DbTraffic.Totals> taken = DbTraffic.drain();
        long awakeSeconds = awakeUnstoredMillis / 1000;
        awakeUnstoredMillis -= awakeSeconds * 1000;
        if (taken.isEmpty() && awakeSeconds == 0) {
            return;
        }
        LocalDate day = LocalDate.now(ZoneOffset.UTC);
        try {
            List<Object[]> rows = new ArrayList<>();
            long in = 0;
            long out = 0;
            for (Map.Entry<String, DbTraffic.Totals> entry : taken.entrySet()) {
                DbTraffic.Totals t = entry.getValue();
                rows.add(new Object[]{day, shorten(entry.getKey()), t.received(), t.sent(), t.calls()});
                in += t.received();
                out += t.sent();
            }
            if (!rows.isEmpty()) {
                jdbc.batchUpdate("""
                        INSERT INTO db_traffic (day, source, bytes_in, bytes_out, calls) VALUES (?, ?, ?, ?, ?)
                        ON CONFLICT (day, source) DO UPDATE SET bytes_in = db_traffic.bytes_in + EXCLUDED.bytes_in,
                            bytes_out = db_traffic.bytes_out + EXCLUDED.bytes_out, calls = db_traffic.calls + EXCLUDED.calls""", rows);
            }
            if (awakeSeconds > 0) {
                jdbc.update("""
                        INSERT INTO db_awake (day, seconds) VALUES (?, ?)
                        ON CONFLICT (day) DO UPDATE SET seconds = db_awake.seconds + EXCLUDED.seconds""", day, awakeSeconds);
            }
            if (YearMonth.from(day).equals(loadedMonth)) {
                monthIn += in;
                monthOut += out;
                monthAwakeSeconds += awakeSeconds;
            }
        } catch (DataAccessException e) {
            // the database is unreachable: keep the counts for the next try
            DbTraffic.putBack(taken);
            awakeUnstoredMillis += awakeSeconds * 1000;
            log.debug("Could not store the database traffic: {}", e.getMessage());
        }
    }

    private static String shorten(String source) {
        return source.length() <= 200 ? source : source.substring(0, 200);
    }

    // This month's stored totals, read once per month (only when the database is awake anyway, unless `force`)
    private synchronized boolean ensureMonth(boolean force) {
        YearMonth month = YearMonth.now(ZoneOffset.UTC);
        if (month.equals(loadedMonth)) {
            return true;
        }
        if (!force && !recentlyUsed()) {
            return false;
        }
        try {
            Map<String, Object> sums = jdbc.queryForMap(
                    "SELECT COALESCE(SUM(bytes_in), 0) AS i, COALESCE(SUM(bytes_out), 0) AS o FROM db_traffic WHERE day >= ?", month.atDay(1));
            Long awake = jdbc.queryForObject("SELECT COALESCE(SUM(seconds), 0) FROM db_awake WHERE day >= ?", Long.class, month.atDay(1));
            monthIn = ((Number) sums.get("i")).longValue();
            monthOut = ((Number) sums.get("o")).longValue();
            monthAwakeSeconds = awake == null ? 0 : awake;
            loadedMonth = month;
            return true;
        } catch (DataAccessException e) {
            return false;
        }
    }

    // ---------- The meters ----------

    public Usage usage() {
        boolean loaded = ensureMonth(false);
        long pendingIn = DbTraffic.pending().values().stream().mapToLong(DbTraffic.Totals::received).sum();
        long transferBytes;
        long awakeSeconds;
        synchronized (this) {
            transferBytes = (loaded ? monthIn : 0) + pendingIn;
            awakeSeconds = (loaded ? monthAwakeSeconds : 0) + awakeUnstoredMillis / 1000;
        }
        Neon official = neon(false);
        double elapsed = monthElapsed(LocalDateTime.now(ZoneOffset.UTC));

        double transferUsed = transferBytes / 1e6;
        if (official != null && official.transferBytes() != null) {
            transferUsed = Math.max(transferUsed, official.transferBytes() / 1e6);
        }
        double cuHours = awakeSeconds / 3600.0 * minCu;
        if (official != null && official.computeHours() != null) {
            cuHours = Math.max(cuHours, official.computeHours());
        }
        Meter transfer = meter(transferUsed, transferBudgetMb, elapsed);
        Meter compute = meter(cuHours, computeBudget, elapsed);
        long size = storageBytes;
        if (official != null && official.storageBytes() != null) {
            size = Math.max(size, official.storageBytes());
        }
        Meter storage = size < 0 ? null : storageMeter(size / 1e6, storageLimitMb * 1.048576);
        List<String> warnings = warnings(transfer, compute, storage, elapsed, loaded);
        return new Usage(YearMonth.now(ZoneOffset.UTC).toString(), level(transfer, compute, storage, elapsed), transfer, compute, storage,
                awakeSeconds, warnings, official, official == null || official.error() != null);
    }

    // The space has no monthly pace: what is stored stays until it is deleted
    static Meter storageMeter(double usedMb, double limitMb) {
        double percent = limitMb <= 0 ? 0 : usedMb * 100 / limitMb;
        return new Meter(round(usedMb), round(limitMb), round(percent), round(usedMb), round(percent));
    }

    // Twice a day while the database is awake anyway (BackgroundJobs): its size, for the warnings and the emails
    public void checkStorage() {
        if (System.currentTimeMillis() - storageCheckedAt < 12 * 3_600_000L) {
            return;
        }
        storageCheckedAt = System.currentTimeMillis();
        Long size = jdbc.queryForObject("SELECT pg_database_size(current_database())", Long.class);
        if (size != null) {
            storageBytes = size;
        }
    }

    // Share of the month gone by (0..1)
    static double monthElapsed(LocalDateTime now) {
        LocalDateTime start = now.toLocalDate().withDayOfMonth(1).atStartOfDay();
        LocalDateTime end = start.plusMonths(1);
        return Duration.between(start, now).toSeconds() / (double) Duration.between(start, end).toSeconds();
    }

    static Meter meter(double used, double budget, double elapsed) {
        double percent = budget <= 0 ? 0 : used * 100 / budget;
        // a projection from the first two days says little
        double projected = elapsed >= 0.07 ? used / elapsed : used;
        return new Meter(round(used), budget, round(percent), round(projected), round(budget <= 0 ? 0 : projected * 100 / budget));
    }

    private static double round(double value) {
        return Math.round(value * 10) / 10.0;
    }

    static Level level(Meter transfer, Meter compute, Meter storage, double elapsed) {
        double worst = Math.max(Math.max(transfer.percent(), compute.percent()), storage == null ? 0 : storage.percent());
        if (worst >= THRESHOLDS[2]) {
            return Level.CRITICAL;
        }
        if (worst >= THRESHOLDS[1]) {
            return Level.WARNING;
        }
        boolean pace = elapsed >= 0.07 && Math.max(transfer.projectedPercent(), compute.projectedPercent()) >= 100;
        return worst >= THRESHOLDS[0] || pace ? Level.WATCH : Level.OK;
    }

    static List<String> warnings(Meter transfer, Meter compute, Meter storage, double elapsed, boolean loaded) {
        List<String> list = new ArrayList<>();
        if (!loaded) {
            list.add("Totalul lunii se incarca la urmatoarea folosire a bazei de date; deocamdata se vede doar ce s-a masurat de la pornire.");
        }
        add(list, "transferului de date (" + size(transfer.budget()) + " pe luna)", transfer, elapsed, DbUsageService::size);
        add(list, "orelor de calcul (" + format(compute.budget()) + " CU-ore pe luna)", compute, elapsed, hours -> format(hours) + " CU-ore");
        if (storage != null && storage.percent() >= 100) {
            list.add("Baza de date a ajuns la limita de spatiu (" + format(gigabytes(storage)) + " GB): Neon refuza scrierile noi "
                    + "(oferte, anunturi, conturi) pana cand faci loc. Sterge datele demo sau apasa „Curata acum” in tab-ul „Baza de date”.");
        } else if (storage != null && storage.percent() >= THRESHOLDS[0]) {
            list.add("Baza de date ocupa " + format(storage.used()) + " MB, adica " + format(storage.percent()) + "% din spatiul de "
                    + format(gigabytes(storage)) + " GB. Peste limita, Neon refuza scrierile noi.");
        }
        return list;
    }

    private static void add(List<String> list, String what, Meter meter, double elapsed, java.util.function.DoubleFunction<String> amount) {
        if (meter.percent() >= 100) {
            list.add("Ai depasit limita " + what + ": Neon opreste baza de date pana luna viitoare.");
        } else if (meter.percent() >= THRESHOLDS[0]) {
            list.add("Ai folosit " + format(meter.percent()) + "% din limita " + what + ".");
        }
        if (elapsed >= 0.07 && meter.percent() < 100 && meter.projectedPercent() >= 100) {
            list.add("La ritmul de pana acum ajungi la " + format(meter.projectedPercent()) + "% din limita " + what
                    + " pana la sfarsitul lunii (" + amount.apply(meter.projected()) + ").");
        }
    }

    private static String format(double value) {
        return String.format(Locale.ROOT, value >= 100 || value == Math.rint(value) ? "%.0f" : "%.1f", value).replace('.', ',');
    }

    // Megabytes as people read them: "750 MB", "1,2 GB"
    static String size(double megabytes) {
        return megabytes >= 1000 ? format(megabytes / 1000) + " GB" : format(megabytes) + " MB";
    }

    // Neon's "1 GB" of space is 1 GiB, while the meter counts megabytes of 10^6 bytes like the transfer
    private static double gigabytes(Meter storage) {
        return round(storage.budget() / 1073.741824);
    }

    // ---------- Report for the admin page ----------

    public Report report() {
        ensureMonth(true);
        Usage usage = usage();
        YearMonth month = YearMonth.now(ZoneOffset.UTC);
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        Map<String, DbTraffic.Totals> pending = DbTraffic.pending();
        long pendingAwake;
        synchronized (this) {
            pendingAwake = awakeUnstoredMillis / 1000;
        }

        Map<LocalDate, long[]> byDay = new LinkedHashMap<>();
        for (LocalDate d = month.atDay(1); !d.isAfter(today); d = d.plusDays(1)) {
            byDay.put(d, new long[3]);
        }
        jdbc.query("SELECT day, SUM(bytes_in), SUM(bytes_out) FROM db_traffic WHERE day >= ? GROUP BY day", rs -> {
            long[] row = byDay.get(rs.getDate(1).toLocalDate());
            if (row != null) {
                row[0] += rs.getLong(2);
                row[1] += rs.getLong(3);
            }
        }, month.atDay(1));
        jdbc.query("SELECT day, seconds FROM db_awake WHERE day >= ?", rs -> {
            long[] row = byDay.get(rs.getDate(1).toLocalDate());
            if (row != null) {
                row[2] += rs.getLong(2);
            }
        }, month.atDay(1));
        long[] todayRow = byDay.get(today);
        pending.values().forEach(t -> {
            todayRow[0] += t.received();
            todayRow[1] += t.sent();
        });
        todayRow[2] += pendingAwake;
        List<Day> days = byDay.entrySet().stream().map(e -> new Day(e.getKey(), e.getValue()[0], e.getValue()[1], e.getValue()[2])).toList();

        List<Source> monthSources = sources("SELECT source, SUM(bytes_in), SUM(bytes_out), SUM(calls) FROM db_traffic WHERE day >= ? GROUP BY source",
                month.atDay(1), pending);
        List<Source> todaySources = sources("SELECT source, SUM(bytes_in), SUM(bytes_out), SUM(calls) FROM db_traffic WHERE day >= ? GROUP BY source",
                today, pending);
        return new Report(usage, days, monthSources, todaySources, storage(), startedAt);
    }

    private List<Source> sources(String sql, LocalDate since, Map<String, DbTraffic.Totals> pending) {
        Map<String, long[]> all = new HashMap<>();
        jdbc.query(sql, rs -> {
            all.put(rs.getString(1), new long[]{rs.getLong(2), rs.getLong(3), rs.getLong(4)});
        }, since);
        pending.forEach((source, t) -> {
            long[] row = all.computeIfAbsent(shorten(source), key -> new long[3]);
            row[0] += t.received();
            row[1] += t.sent();
            row[2] += t.calls();
        });
        return all.entrySet().stream()
                .map(e -> new Source(e.getKey(), e.getValue()[0], e.getValue()[1], e.getValue()[2]))
                .sorted(Comparator.comparingLong(Source::bytesIn).reversed())
                .limit(40)
                .toList();
    }

    private Storage storage() {
        Long size = jdbc.queryForObject("SELECT pg_database_size(current_database())", Long.class);
        if (size != null) {
            storageBytes = size;
            storageCheckedAt = System.currentTimeMillis();
        }
        List<Table> tables = jdbc.query("""
                SELECT c.relname, pg_total_relation_size(c.oid), GREATEST(c.reltuples, 0)::bigint
                FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE n.nspname = current_schema() AND c.relkind = 'r'
                ORDER BY 2 DESC LIMIT 12""", (rs, i) -> new Table(rs.getString(1), rs.getLong(2), rs.getLong(3)));
        return new Storage(size == null ? 0 : size, storageLimitMb * 1024 * 1024, tables);
    }

    // ---------- Neon's own numbers (optional) ----------

    public boolean neonConfigured() {
        return !neonApiKey.isBlank() && !neonProjectId.isBlank();
    }

    // Read at most every 15 minutes (its API is not the database: asking doesn't wake it or use the transfer)
    @SuppressWarnings("unchecked")
    Neon neon(boolean fresh) {
        if (!neonConfigured()) {
            return null;
        }
        long now = System.currentTimeMillis();
        if (neon != null && now - neonFetchedAt < (fresh ? 5 * 60_000 : 15 * 60_000)) {
            return neon;
        }
        neonFetchedAt = now;
        try {
            Map<String, Object> body = neonClient.get().uri("/projects/{id}", neonProjectId.trim())
                    .header("Authorization", "Bearer " + neonApiKey.trim())
                    .retrieve().body(Map.class);
            Map<String, Object> project = body == null ? Map.of() : (Map<String, Object>) body.getOrDefault("project", Map.of());
            neon = new Neon(asLong(project.get("data_transfer_bytes")),
                    project.get("compute_time_seconds") == null ? null : asLong(project.get("compute_time_seconds")) / 3600.0,
                    project.get("active_time_seconds") == null ? null : asLong(project.get("active_time_seconds")) / 3600.0,
                    asLong(project.get("synthetic_storage_size")),
                    project.get("consumption_period_end") == null ? null : String.valueOf(project.get("consumption_period_end")), null);
        } catch (RuntimeException e) {
            neon = new Neon(null, null, null, null, null, "Nu am putut citi datele de la Neon: " + e.getClass().getSimpleName());
        }
        return neon;
    }

    private static Long asLong(Object value) {
        return value instanceof Number number ? number.longValue() : value == null ? null : Long.valueOf(value.toString());
    }

    // ---------- Emails to the admins ----------

    // Once per month and meter for each threshold passed (and once when the pace would use up a meter): the highest
    // level already sent is kept in app_settings, so a restart doesn't send it again
    void checkAlerts() {
        if (adminAccess.usernames().isEmpty() || !ensureMonth(false)) {
            return;
        }
        Usage usage = usage();
        lastLevel = usage.level();
        lastTransferPercent = usage.transfer().percent();
        levelAt = System.currentTimeMillis();
        String key = "db_alert:" + usage.month();
        if (!usage.month().equals(alertsMonth)) {
            alertsSent = parseAlerts(jdbc.query("SELECT value FROM app_settings WHERE key = ?", (rs, i) -> rs.getString(1), key)
                    .stream().findFirst().orElse(""));
            alertsMonth = usage.month();
        }
        Map<String, Integer> sent = alertsSent;
        Map<String, Integer> now = new LinkedHashMap<>();
        now.put("t", thresholdIndex(usage.transfer().percent()));
        now.put("c", thresholdIndex(usage.compute().percent()));
        now.put("s", usage.storage() == null ? 0 : thresholdIndex(usage.storage().percent()));
        now.put("p", usage.level() != Level.OK && monthElapsed(LocalDateTime.now(ZoneOffset.UTC)) >= 0.07
                && Math.max(usage.transfer().projectedPercent(), usage.compute().projectedPercent()) >= 100 ? 1 : 0);
        boolean worse = now.entrySet().stream().anyMatch(e -> e.getValue() > sent.getOrDefault(e.getKey(), 0));
        if (!worse) {
            return;
        }
        Map<String, Integer> merged = new LinkedHashMap<>(sent);
        now.forEach((k, v) -> merged.merge(k, v, Math::max));
        jdbc.update("INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value",
                key, formatAlerts(merged));
        alertsSent = merged;
        sendAlert(usage);
    }

    static int thresholdIndex(double percent) {
        int index = 0;
        for (int i = 0; i < THRESHOLDS.length; i++) {
            if (percent >= THRESHOLDS[i]) {
                index = i + 1;
            }
        }
        return index;
    }

    static Map<String, Integer> parseAlerts(String value) {
        Map<String, Integer> map = new HashMap<>();
        for (String part : value.split(",")) {
            String[] kv = part.split("=");
            if (kv.length == 2) {
                try {
                    map.put(kv[0].trim(), Integer.parseInt(kv[1].trim()));
                } catch (NumberFormatException ignored) {
                    // an unreadable entry counts as not sent
                }
            }
        }
        return map;
    }

    static String formatAlerts(Map<String, Integer> map) {
        return map.entrySet().stream().map(e -> e.getKey() + "=" + e.getValue()).reduce((a, b) -> a + "," + b).orElse("");
    }

    private void sendAlert(Usage usage) {
        String stamp = switch (usage.level()) {
            case CRITICAL -> "CRITIC";
            case WARNING -> "AVERTIZARE";
            default -> "ATENTIE";
        };
        EmailLetter letter = EmailLetter.to(null)
                .kicker("BAZA DE DATE · " + usage.month())
                .stamp(stamp)
                .title("Baza de date se apropie de limita")
                .paragraph("Planul gratuit Neon permite " + size(transferBudgetMb) + " de transfer si " + format(computeBudget)
                        + " CU-ore de calcul pe luna. Cand una dintre ele se termina, Neon opreste baza de date pana luna viitoare si site-ul nu mai merge. "
                        + "Spatiul e de " + format(storageLimitMb / 1024.0) + " GB: peste el nu se mai poate scrie nimic.")
                .row("Transfer folosit", size(usage.transfer().used()) + " din " + size(transferBudgetMb) + " ("
                        + format(usage.transfer().percent()) + "%)")
                .row("Transfer la final de luna", "~" + size(usage.transfer().projected()))
                .row("Ore de calcul", "~" + format(usage.compute().used()) + " din " + format(computeBudget) + " CU-ore (" + format(usage.compute().percent()) + "%)")
                .row("Calcul la final de luna", "~" + format(usage.compute().projected()) + " CU-ore");
        if (usage.storage() != null) {
            letter.row("Spatiu ocupat", size(usage.storage().used()) + " din " + format(gigabytes(usage.storage())) + " GB ("
                    + format(usage.storage().percent()) + "%)");
        }
        for (String warning : usage.warnings()) {
            letter.paragraph(warning);
        }
        letter.note("Vezi in pagina de administrare, tab-ul „Baza de date”, ce consuma cel mai mult. Datele demo multe si backup-urile dese consuma cel mai repede.")
                .button("Vezi consumul", emailService.link("/admin?tab=db"))
                .reason("Primesti acest email pentru ca esti administrator pe Licitatii.live.");
        double worst = Math.max(Math.max(usage.transfer().percent(), usage.compute().percent()),
                usage.storage() == null ? 0 : usage.storage().percent());
        String subject = stamp + ": baza de date a folosit " + format(worst) + "% dintr-o limita - Licitatii.live";
        for (String username : adminAccess.usernames()) {
            userRepository.findByUsername(username).filter(admin -> !admin.isBlocked()).ifPresent(admin ->
                    emailService.send(admin.getEmail(), subject, letter));
        }
    }
}
