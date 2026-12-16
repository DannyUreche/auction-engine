package com.DannyU.auction_engine.service;

import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import jakarta.annotation.PreDestroy;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.TimeUnit;

// The public status page (/status): every minute the app notes whether it runs, whether the database worked (judged
// from what the app saw, DatabaseHealth, not by asking it) and its HTTP traffic of the last minute (Micrometer's
// http.server.requests, without the long-lived /api/events streams and the health checks). Uptime = minutes with a
// good check / minutes in the period, so a stopped or restarting app counts as down. Kept 14 days (DbCleanupService).
// The free database is billed by the hours it is awake, so this costs it no extra hour: the checks wait in memory and
// are written in one batch while it is awake anyway (or every 6 hours, and when the app stops), and the page is
// answered from memory - the history from before the start is read once, as hourly sums and the moments something
// changed. A status tab left open used to wake the database every minute.
@Slf4j
@Service
public class StatusService {

    static final int SLOW_MS = 1500;
    static final long STORE_EVERY_MILLIS = 5 * 60_000;
    static final long STORE_AT_LEAST_MILLIS = 6 * 3_600_000L;
    static final int HISTORY = 7 * 24 * 60;

    private final JdbcTemplate jdbc;
    private final MeterRegistry meterRegistry;
    private final DatabaseHealth databaseHealth;
    private final DbUsageService dbUsage;
    private final DatabaseStartup startup;
    private final LocalDateTime startedAt = now();

    // Off in the tests (they share the local database with the running app; they call record() themselves)
    @Value("${app.status.checks-enabled:true}")
    private boolean enabled;

    private long lastCount = -1;
    private double lastTotalMs;
    private long lastErrors;
    private final Deque<Check> history = new ArrayDeque<>();   // since the start, at most 7 days
    private final List<Check> unstored = new ArrayList<>();
    private long lastStoredAt = System.currentTimeMillis();
    private volatile Before before;

    public StatusService(JdbcTemplate jdbc, MeterRegistry meterRegistry, DatabaseHealth databaseHealth, DbUsageService dbUsage,
                         DatabaseStartup startup) {
        this.jdbc = jdbc;
        this.meterRegistry = meterRegistry;
        this.databaseHealth = databaseHealth;
        this.dbUsage = dbUsage;
        this.startup = startup;
    }

    public record Component(String name, boolean ok, String detail) {
    }

    public record Bucket(LocalDateTime start, Double uptime, Integer avgMs, long requests) {
    }

    public record Incident(LocalDateTime start, LocalDateTime end, long minutes, String kind) {
    }

    public record Status(String status, LocalDateTime checkedAt, Double uptime24h, Double uptime7d, Integer avgMsLastHour,
                         long requestsLastHour, long errorsLastHour, List<Component> components, List<Bucket> hours,
                         List<Bucket> days, List<Incident> incidents) {
    }

    record Check(LocalDateTime at, boolean ok, Integer dbMs, int requests, int errors, Integer avgMs) {
    }

    // A stored check after which something changed: the one before it was `previousAt` (null = the first one)
    record Mark(LocalDateTime at, LocalDateTime previousAt, boolean ok) {
    }

    // What the database knew when the app started: hourly sums, the marks, the first and last check
    record Before(Map<LocalDateTime, Sums> hours, List<Mark> marks, LocalDateTime lastAt, LocalDateTime firstAt) {
        static final Before EMPTY = new Before(Map.of(), List.of(), null, null);
    }

    // Always UTC, whatever the JVM's default zone (tests run in local time)
    static LocalDateTime now() {
        return LocalDateTime.now(ZoneOffset.UTC);
    }

    // ---------- Recording ----------

    @Scheduled(fixedRate = 60_000, initialDelay = 20_000)
    public void check() {
        if (!enabled) {
            return;
        }
        sample();
        // while the database is unavailable since startup the checks (failed ones) wait in memory, at most 7 days
        long sinceStore = System.currentTimeMillis() - lastStoredAt;
        if (startup.ready() && ((sinceStore >= STORE_EVERY_MILLIS && dbUsage.recentlyUsed()) || sinceStore >= STORE_AT_LEAST_MILLIS)) {
            store();
        }
    }

    // One check, stored right away (the tests use it)
    public void record() {
        sample();
        store();
    }

    @PreDestroy
    public void storeOnShutdown() {
        if (enabled && startup.ready()) {
            store();
        }
    }

    synchronized void sample() {
        long count = 0;
        double totalMs = 0;
        long errors = 0;
        for (Timer timer : meterRegistry.find("http.server.requests").timers()) {
            String uri = String.valueOf(timer.getId().getTag("uri"));
            if ("/api/events".equals(uri) || "/api/health".equals(uri) || uri.startsWith("/actuator")) {
                continue;
            }
            count += timer.count();
            totalMs += timer.totalTime(TimeUnit.MILLISECONDS);
            if (String.valueOf(timer.getId().getTag("status")).startsWith("5")) {
                errors += timer.count();
            }
        }
        int requests = 0;
        int failed = 0;
        Integer avgMs = null;
        if (lastCount >= 0 && count >= lastCount) {
            requests = (int) (count - lastCount);
            failed = (int) Math.max(0, errors - lastErrors);
            avgMs = requests == 0 ? null : (int) Math.round((totalMs - lastTotalMs) / requests);
        }
        lastCount = count;
        lastTotalMs = totalMs;
        lastErrors = errors;
        Check check = new Check(now().truncatedTo(ChronoUnit.SECONDS), databaseHealth.ok(), databaseHealth.lastProbeMs(), requests, failed, avgMs);
        history.addLast(check);
        unstored.add(check);
        LocalDateTime oldest = check.at().minusDays(7);
        while (!history.isEmpty() && history.peekFirst().at().isBefore(oldest)) {
            history.removeFirst();
        }
        if (unstored.size() > HISTORY) {
            unstored.removeFirst();
        }
    }

    synchronized void store() {
        lastStoredAt = System.currentTimeMillis();
        if (unstored.isEmpty()) {
            return;
        }
        List<Object[]> rows = unstored.stream()
                .map(c -> new Object[]{Timestamp.valueOf(c.at()), c.ok(), c.dbMs(), c.requests(), c.errors(), c.avgMs()})
                .toList();
        try {
            jdbc.batchUpdate("INSERT INTO status_checks (checked_at, ok, db_ms, requests, errors, avg_ms) VALUES (?, ?, ?, ?, ?, ?)", rows);
            unstored.clear();
        } catch (DataAccessException e) {
            log.debug("Status checks not stored yet: {}", e.getMessage());
        }
    }

    // ---------- The history from before the start (read once) ----------

    // Once the database can be used (DatabaseStartup): at startup, or when it answers again after the app started without it
    @EventListener(DatabaseStartup.Ready.class)
    public void loadBefore() {
        if (before != null || !startup.ready()) {
            return;
        }
        LocalDateTime since = startedAt.minusDays(7);
        try {
            Map<LocalDateTime, Sums> hours = new TreeMap<>();
            jdbc.query("""
                    SELECT date_trunc('hour', checked_at), COUNT(*), COUNT(*) FILTER (WHERE ok), COALESCE(SUM(requests), 0),
                           COALESCE(SUM(errors), 0), COALESCE(SUM(avg_ms::bigint * requests) FILTER (WHERE avg_ms IS NOT NULL), 0)
                    FROM status_checks WHERE checked_at >= ? AND checked_at < ? GROUP BY 1""", rs -> {
                Sums sums = new Sums();
                sums.add(rs.getLong(2), rs.getLong(3), rs.getLong(4), rs.getLong(5), rs.getLong(6));
                hours.put(rs.getTimestamp(1).toLocalDateTime(), sums);
            }, Timestamp.valueOf(since), Timestamp.valueOf(startedAt));
            // only the checks after which something changed: a gap of more than 2 minutes, or ok <-> failing
            List<Mark> marks = jdbc.query("""
                    SELECT checked_at, prev_at, ok FROM (
                        SELECT checked_at, ok, LAG(checked_at) OVER w AS prev_at, LAG(ok) OVER w AS prev_ok
                        FROM status_checks WHERE checked_at >= ? AND checked_at < ? WINDOW w AS (ORDER BY checked_at)) t
                    WHERE prev_at IS NULL OR checked_at - prev_at > INTERVAL '2 minutes' OR prev_ok <> ok
                    ORDER BY checked_at""", (rs, i) -> new Mark(rs.getTimestamp(1).toLocalDateTime(),
                    rs.getTimestamp(2) == null ? null : rs.getTimestamp(2).toLocalDateTime(), rs.getBoolean(3)),
                    Timestamp.valueOf(since), Timestamp.valueOf(startedAt));
            Timestamp[] edges = jdbc.queryForObject("SELECT MIN(checked_at), MAX(checked_at) FROM status_checks WHERE checked_at >= ? AND checked_at < ?",
                    (rs, i) -> new Timestamp[]{rs.getTimestamp(1), rs.getTimestamp(2)}, Timestamp.valueOf(since), Timestamp.valueOf(startedAt));
            before = new Before(hours, marks, edges[1] == null ? null : edges[1].toLocalDateTime(),
                    edges[0] == null ? null : edges[0].toLocalDateTime());
        } catch (DataAccessException e) {
            log.debug("Status history not loaded yet: {}", e.getMessage());
        }
    }

    // The history from before the start; while it can't be read (database down at startup) it is tried again when the
    // database is awake anyway
    private Before stored() {
        if (before == null && dbUsage.recentlyUsed()) {
            loadBefore();
        }
        return before == null ? Before.EMPTY : before;
    }

    // ---------- Reading ----------

    // Sums of the checks of one hour
    static final class Sums {
        long checks;
        long good;
        long requests;
        long errors;
        long weighted;

        void add(long checks, long good, long requests, long errors, long weighted) {
            this.checks += checks;
            this.good += good;
            this.requests += requests;
            this.errors += errors;
            this.weighted += weighted;
        }

        void add(Sums other) {
            add(other.checks, other.good, other.requests, other.errors, other.weighted);
        }

        void add(Check c) {
            add(1, c.ok() ? 1 : 0, c.requests(), c.errors(), c.avgMs() == null ? 0 : (long) c.avgMs() * c.requests());
        }
    }

    public Status status() {
        LocalDateTime now = now();
        LocalDateTime since = now.minusDays(7);
        Before stored = stored();
        List<Check> checks;
        synchronized (this) {
            checks = new ArrayList<>(history);
        }

        TreeMap<LocalDateTime, Sums> hours = new TreeMap<>();
        stored.hours().forEach((hour, sums) -> hours.computeIfAbsent(hour, k -> new Sums()).add(sums));
        for (Check c : checks) {
            hours.computeIfAbsent(c.at().truncatedTo(ChronoUnit.HOURS), k -> new Sums()).add(c);
        }
        LocalDateTime firstCheck = stored.firstAt() != null ? stored.firstAt() : checks.isEmpty() ? now : checks.getFirst().at();
        Check latest = !checks.isEmpty() ? checks.getLast()
                : stored.lastAt() == null ? null : new Check(stored.lastAt(), lastStoredOk(stored), null, 0, 0, null);

        List<Bucket> hourBuckets = new ArrayList<>();
        LocalDateTime hourStart = now.truncatedTo(ChronoUnit.HOURS).minusHours(23);
        for (int i = 0; i < 24; i++) {
            hourBuckets.add(bucket(hours, hourStart.plusHours(i), hourStart.plusHours(i + 1), firstCheck, now));
        }
        List<Bucket> dayBuckets = new ArrayList<>();
        LocalDateTime dayStart = now.truncatedTo(ChronoUnit.DAYS).minusDays(6);
        for (int i = 0; i < 7; i++) {
            dayBuckets.add(bucket(hours, dayStart.plusDays(i), dayStart.plusDays(i + 1), firstCheck, now));
        }
        Bucket day = bucket(hours, now.truncatedTo(ChronoUnit.HOURS).minusHours(23), now, firstCheck, now);
        Bucket week = bucket(hours, since.truncatedTo(ChronoUnit.HOURS), now, firstCheck, now);

        // the last hour from the checks in memory (since the start, if that was less than an hour ago)
        Sums lastHour = new Sums();
        checks.stream().filter(c -> !c.at().isBefore(now.minusHours(1))).forEach(lastHour::add);
        Integer avgLastHour = lastHour.requests == 0 ? null : (int) (lastHour.weighted / lastHour.requests);

        boolean fresh = latest != null && latest.at().isAfter(now.minusMinutes(3));
        boolean dbOk = fresh && latest.ok();
        boolean slow = avgLastHour != null && avgLastHour > SLOW_MS;
        List<Component> components = List.of(
                new Component("Aplicatie", fresh, fresh ? "verificata acum " + Math.max(0, ChronoUnit.SECONDS.between(latest.at(), now)) + " s" : "fara verificari recente"),
                new Component("Baza de date", dbOk, dbOk ? databaseDetail() : "nu raspunde"),
                new Component("Raspunsuri API", !slow && lastHour.errors == 0,
                        avgLastHour == null ? "fara trafic in ultima ora" : avgLastHour + " ms in medie, " + lastHour.errors + " erori in ultima ora"));
        String status = !fresh || !dbOk ? "DOWN" : slow || lastHour.errors > 0 ? "DEGRADED" : "OK";
        return new Status(status, latest == null ? null : latest.at(), day.uptime(), week.uptime(), avgLastHour, lastHour.requests,
                lastHour.errors, components, hourBuckets, dayBuckets, incidents(stored, checks, since, now));
    }

    // ok of the last stored check = ok of the last mark (nothing changed after it)
    private static boolean lastStoredOk(Before stored) {
        return stored.marks().isEmpty() || stored.marks().getLast().ok();
    }

    // The free database sleeps when nobody uses it and wakes up with the first request
    private static String databaseDetail() {
        long lastAnswer = DbTraffic.lastReceivedAt();
        long minutes = lastAnswer <= 0 ? Long.MAX_VALUE : (System.currentTimeMillis() - lastAnswer) / 60_000;
        return minutes < 1 ? "a raspuns acum cateva secunde"
                : minutes < 5 ? "a raspuns acum " + minutes + " min"
                : "in repaus, porneste la prima cerere";
    }

    // Uptime of a period = good checks / minutes covered (only since the first check ever, so a new install isn't "down")
    private static Bucket bucket(Map<LocalDateTime, Sums> hours, LocalDateTime start, LocalDateTime end, LocalDateTime firstCheck, LocalDateTime now) {
        LocalDateTime from = start.isBefore(firstCheck) ? firstCheck : start;
        LocalDateTime to = end.isAfter(now) ? now : end;
        long minutes = ChronoUnit.MINUTES.between(from, to);
        Sums inside = new Sums();
        LocalDateTime firstHour = start.truncatedTo(ChronoUnit.HOURS);
        hours.forEach((hour, sums) -> {
            if (!hour.isBefore(firstHour) && hour.isBefore(end)) {
                inside.add(sums);
            }
        });
        Double uptime = minutes < 1 ? null : Math.min(100.0, Math.round(inside.good * 1000.0 / minutes) / 10.0);
        return new Bucket(start, uptime, inside.requests == 0 ? null : (int) (inside.weighted / inside.requests), inside.requests);
    }

    // Gaps of more than 2 minutes between checks (app down or restarting) and stretches when the database failed,
    // newest first (at most 20)
    static List<Incident> incidents(Before stored, List<Check> checks, LocalDateTime since, LocalDateTime now) {
        List<Incident> incidents = new ArrayList<>();
        LocalDateTime[] downSince = {null};
        java.util.function.BiConsumer<LocalDateTime, Check> step = (previousAt, check) -> {
            if (previousAt != null && ChronoUnit.MINUTES.between(previousAt, check.at()) > 2) {
                incidents.add(new Incident(previousAt, check.at(), ChronoUnit.MINUTES.between(previousAt, check.at()),
                        "Aplicatia nu a raspuns (oprire sau repornire)"));
            }
            if (!check.ok() && downSince[0] == null) {
                downSince[0] = check.at();
            } else if (check.ok() && downSince[0] != null) {
                incidents.add(new Incident(downSince[0], check.at(), Math.max(1, ChronoUnit.MINUTES.between(downSince[0], check.at())),
                        "Baza de date nu a raspuns"));
                downSince[0] = null;
            }
        };
        for (Mark mark : stored.marks()) {
            step.accept(mark.previousAt(), new Check(mark.at(), mark.ok(), null, 0, 0, null));
        }
        LocalDateTime previous = stored.lastAt();
        for (Check check : checks) {
            step.accept(previous, check);
            previous = check.at();
        }
        if (downSince[0] != null) {
            incidents.add(new Incident(downSince[0], null, Math.max(1, ChronoUnit.MINUTES.between(downSince[0], now)), "Baza de date nu raspunde"));
        }
        if (previous != null && ChronoUnit.MINUTES.between(previous, now) > 3) {
            incidents.add(new Incident(previous, null, ChronoUnit.MINUTES.between(previous, now), "Aplicatia nu raspunde acum"));
        }
        return incidents.stream()
                .filter(incident -> incident.end() == null || incident.end().isAfter(since))
                .sorted((a, b) -> b.start().compareTo(a.start()))
                .limit(20)
                .toList();
    }
}
