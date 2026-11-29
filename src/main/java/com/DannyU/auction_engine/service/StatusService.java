package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.repository.DatabaseProbe;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;

// The public status page (/status): every minute the app checks the database and records its HTTP traffic of the
// last minute (Micrometer's http.server.requests, without the long-lived /api/events streams). Uptime = minutes
// with a good check / minutes in the period, so a stopped or restarting app counts as down. Kept 14 days.
@Service
@RequiredArgsConstructor
public class StatusService {

    static final int KEEP_DAYS = 14;
    static final int SLOW_MS = 1500;

    private final EntityManager entityManager;
    private final DatabaseProbe probe;
    private final MeterRegistry meterRegistry;

    // Off in the tests (they share the local database with the running app)
    @org.springframework.beans.factory.annotation.Value("${app.status.checks-enabled:true}")
    private boolean enabled;

    private long lastCount = -1;
    private double lastTotalMs;
    private long lastErrors;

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

    // ---------- Recording ----------

    @Scheduled(fixedRate = 60_000, initialDelay = 20_000)
    @Transactional
    public void check() {
        if (enabled) {
            record();
        }
    }

    // Always UTC, whatever the JVM's default zone (tests run in local time)
    static LocalDateTime now() {
        return LocalDateTime.now(java.time.ZoneOffset.UTC);
    }

    @Transactional
    public void record() {
        Integer dbMs = null;
        boolean ok = true;
        long started = System.nanoTime();
        try {
            probe.ping();
            dbMs = (int) ((System.nanoTime() - started) / 1_000_000);
        } catch (RuntimeException e) {
            ok = false;
        }
        long count = 0;
        double totalMs = 0;
        long errors = 0;
        for (Timer timer : meterRegistry.find("http.server.requests").timers()) {
            if ("/api/events".equals(timer.getId().getTag("uri")) || String.valueOf(timer.getId().getTag("uri")).startsWith("/actuator")) {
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
        entityManager.createNativeQuery("INSERT INTO status_checks (checked_at, ok, db_ms, requests, errors, avg_ms) VALUES (:at, :ok, :db, :req, :err, :avg)")
                .setParameter("at", now().truncatedTo(ChronoUnit.SECONDS))
                .setParameter("ok", ok)
                .setParameter("db", dbMs)
                .setParameter("req", requests)
                .setParameter("err", failed)
                .setParameter("avg", avgMs)
                .executeUpdate();
    }

    @Scheduled(cron = "0 17 3 * * *")
    @Transactional
    public void cleanUp() {
        entityManager.createNativeQuery("DELETE FROM status_checks WHERE checked_at < :before")
                .setParameter("before", now().minusDays(KEEP_DAYS)).executeUpdate();
    }

    // ---------- Reading ----------

    private record Check(LocalDateTime at, boolean ok, Integer dbMs, int requests, int errors, Integer avgMs) {
    }

    @Transactional(readOnly = true)
    @SuppressWarnings("unchecked")
    public Status status() {
        LocalDateTime now = now();
        List<Object[]> rows = entityManager.createNativeQuery(
                        "SELECT checked_at, ok, db_ms, requests, errors, avg_ms FROM status_checks WHERE checked_at >= :since ORDER BY checked_at")
                .setParameter("since", now.minusDays(7)).getResultList();
        List<Check> checks = rows.stream().map(r -> new Check(time(r[0]), Boolean.TRUE.equals(r[1]), integer(r[2]),
                integer(r[3]) == null ? 0 : integer(r[3]), integer(r[4]) == null ? 0 : integer(r[4]), integer(r[5]))).toList();
        LocalDateTime firstCheck = checks.isEmpty() ? now : checks.getFirst().at();

        List<Bucket> hours = new ArrayList<>();
        LocalDateTime hourStart = now.truncatedTo(ChronoUnit.HOURS).minusHours(23);
        for (int i = 0; i < 24; i++) {
            hours.add(bucket(checks, hourStart.plusHours(i), hourStart.plusHours(i + 1), firstCheck, now));
        }
        List<Bucket> days = new ArrayList<>();
        LocalDateTime dayStart = now.truncatedTo(ChronoUnit.DAYS).minusDays(6);
        for (int i = 0; i < 7; i++) {
            days.add(bucket(checks, dayStart.plusDays(i), dayStart.plusDays(i + 1), firstCheck, now));
        }
        Bucket day = bucket(checks, now.minusHours(24), now, firstCheck, now);
        Bucket week = bucket(checks, now.minusDays(7), now, firstCheck, now);
        Bucket lastHour = bucket(checks, now.minusHours(1), now, firstCheck, now);
        long errorsLastHour = checks.stream().filter(c -> c.at().isAfter(now.minusHours(1))).mapToLong(Check::errors).sum();

        Check latest = checks.isEmpty() ? null : checks.getLast();
        boolean fresh = latest != null && latest.at().isAfter(now.minusMinutes(3));
        boolean dbOk = fresh && latest.ok();
        boolean slow = lastHour.avgMs() != null && lastHour.avgMs() > SLOW_MS;
        List<Component> components = List.of(
                new Component("Aplicatie", fresh, fresh ? "verificata acum " + secondsAgo(latest.at(), now) + " s" : "fara verificari recente"),
                new Component("Baza de date", dbOk, dbOk ? latest.dbMs() + " ms" : "nu raspunde"),
                new Component("Raspunsuri API", !slow && errorsLastHour == 0,
                        lastHour.avgMs() == null ? "fara trafic in ultima ora" : lastHour.avgMs() + " ms in medie, " + errorsLastHour + " erori in ultima ora"));
        String status = !fresh || !dbOk ? "DOWN" : slow || errorsLastHour > 0 ? "DEGRADED" : "OK";
        return new Status(status, latest == null ? null : latest.at(), day.uptime(), week.uptime(), lastHour.avgMs(), lastHour.requests(),
                errorsLastHour, components, hours, days, incidents(checks, now));
    }

    // Uptime of a period = good checks / minutes covered (only since the first check ever, so a new install isn't "down")
    private static Bucket bucket(List<Check> checks, LocalDateTime start, LocalDateTime end, LocalDateTime firstCheck, LocalDateTime now) {
        LocalDateTime from = start.isBefore(firstCheck) ? firstCheck : start;
        LocalDateTime to = end.isAfter(now) ? now : end;
        long minutes = ChronoUnit.MINUTES.between(from, to);
        List<Check> inside = checks.stream().filter(c -> !c.at().isBefore(start) && c.at().isBefore(end)).toList();
        Double uptime = minutes < 1 ? null : Math.min(100.0, Math.round(inside.stream().filter(Check::ok).count() * 1000.0 / minutes) / 10.0);
        long requests = inside.stream().mapToLong(Check::requests).sum();
        long weighted = inside.stream().filter(c -> c.avgMs() != null).mapToLong(c -> (long) c.avgMs() * c.requests()).sum();
        return new Bucket(start, uptime, requests == 0 ? null : (int) (weighted / requests), requests);
    }

    // Gaps of more than 2 minutes between checks (app down or restarting) and failed database checks
    private static List<Incident> incidents(List<Check> checks, LocalDateTime now) {
        List<Incident> incidents = new ArrayList<>();
        for (int i = 1; i < checks.size(); i++) {
            long gap = ChronoUnit.MINUTES.between(checks.get(i - 1).at(), checks.get(i).at());
            if (gap > 2) {
                incidents.add(new Incident(checks.get(i - 1).at(), checks.get(i).at(), gap, "Aplicatia nu a raspuns (oprire sau repornire)"));
            }
        }
        LocalDateTime downSince = null;
        for (Check check : checks) {
            if (!check.ok() && downSince == null) {
                downSince = check.at();
            } else if (check.ok() && downSince != null) {
                incidents.add(new Incident(downSince, check.at(), Math.max(1, ChronoUnit.MINUTES.between(downSince, check.at())), "Baza de date nu a raspuns"));
                downSince = null;
            }
        }
        if (!checks.isEmpty() && ChronoUnit.MINUTES.between(checks.getLast().at(), now) > 3) {
            incidents.add(new Incident(checks.getLast().at(), null, ChronoUnit.MINUTES.between(checks.getLast().at(), now), "Aplicatia nu raspunde acum"));
        }
        incidents.sort((a, b) -> b.start().compareTo(a.start()));
        return incidents.size() > 20 ? incidents.subList(0, 20) : incidents;
    }

    private static long secondsAgo(LocalDateTime at, LocalDateTime now) {
        return Math.max(0, ChronoUnit.SECONDS.between(at, now));
    }

    private static LocalDateTime time(Object value) {
        return value instanceof java.sql.Timestamp ts ? ts.toLocalDateTime() : (LocalDateTime) value;
    }

    private static Integer integer(Object value) {
        return value == null ? null : ((Number) value).intValue();
    }
}
