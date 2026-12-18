package com.DannyU.auction_engine.service;

import org.junit.jupiter.api.Test;

import java.net.ConnectException;
import java.sql.SQLException;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

// The rules that keep the free database (Neon) inside its monthly limits: when background jobs may wake it, the
// warning levels and texts, the search answers kept in memory, and the status page's incidents. No database needed.
class DbBudgetTest {

    private static final LocalDateTime NOON = LocalDateTime.of(2026, 12, 14, 12, 0);

    // ---------- QuietGate: a job wakes the database only when it has to ----------

    @Test
    void gateRunsAtFirstWithVisitorsWhenDueAndAfterTheSafetyInterval() {
        QuietGate gate = new QuietGate(Duration.ofHours(6));
        assertThat(gate.open(NOON, false)).as("nothing known yet").isTrue();

        gate.ran(NOON, NOON.plusHours(1));
        assertThat(gate.open(NOON.plusMinutes(15), false)).as("asleep, nothing due").isFalse();
        assertThat(gate.open(NOON.plusMinutes(15), true)).as("awake anyway for a visitor").isTrue();
        assertThat(gate.open(NOON.plusHours(1), false)).as("the first auction ends now").isTrue();

        gate.ran(NOON, null);
        assertThat(gate.open(NOON.plusHours(5), false)).as("nothing will be due").isFalse();
        assertThat(gate.open(NOON.plusHours(6), false)).as("safety interval").isTrue();

        gate.wake();
        assertThat(gate.open(NOON.plusMinutes(1), false)).as("a new listing ends sooner").isTrue();
    }

    @Test
    void lowBudgetGroupsDueRunsTogether() {
        QuietGate gate = new QuietGate(Duration.ofHours(6));
        gate.ran(NOON, NOON.plusMinutes(5));
        // due, but the last run was only 5 minutes ago: with a 20 minute gap it waits (and does both at once)
        assertThat(gate.open(NOON.plusMinutes(5), false, Duration.ofMinutes(20))).isFalse();
        assertThat(gate.open(NOON.plusMinutes(20), false, Duration.ofMinutes(20))).isTrue();
        assertThat(gate.open(NOON.plusMinutes(5), true, Duration.ofMinutes(20))).as("visitors: at once").isTrue();
    }

    @Test
    void aDueTimeInThePastIsTriedAgainInAMinuteNotEvery15Seconds() {
        assertThat(BackgroundJobs.retryIfPast(NOON, NOON.minusMinutes(3))).isEqualTo(NOON.plusMinutes(1));
        assertThat(BackgroundJobs.retryIfPast(NOON, NOON)).isEqualTo(NOON.plusMinutes(1));
        assertThat(BackgroundJobs.retryIfPast(NOON, NOON.plusHours(2))).isEqualTo(NOON.plusHours(2));
        assertThat(BackgroundJobs.retryIfPast(NOON, null)).isNull();
    }

    // ---------- Meters, levels and warnings ----------

    @Test
    void meterProjectsTheMonthOnlyAfterTheFirstDays() {
        DbUsageService.Meter early = DbUsageService.meter(200, 5000, 0.05);
        assertThat(early.percent()).isEqualTo(4.0);
        assertThat(early.projected()).as("two days say little").isEqualTo(200.0);

        DbUsageService.Meter half = DbUsageService.meter(2000, 5000, 0.5);
        assertThat(half.percent()).isEqualTo(40.0);
        assertThat(half.projected()).isEqualTo(4000.0);
        assertThat(half.projectedPercent()).isEqualTo(80.0);
    }

    @Test
    void levelFollowsTheWorstMeterAndThePace() {
        DbUsageService.Meter low = DbUsageService.meter(100, 5000, 0.5);
        DbUsageService.Meter fast = DbUsageService.meter(2600, 5000, 0.5); // 52%, on pace for 104%
        DbUsageService.Meter quarterPace = DbUsageService.meter(1500, 5000, 0.25); // 30%, on pace for 120%
        DbUsageService.Meter high = DbUsageService.meter(80, 100, 0.5);
        DbUsageService.Meter full = DbUsageService.meter(95, 100, 0.5);

        assertThat(DbUsageService.level(low, low, null, 0.5)).isEqualTo(DbUsageService.Level.OK);
        assertThat(DbUsageService.level(fast, low, null, 0.5)).isEqualTo(DbUsageService.Level.WATCH);
        assertThat(DbUsageService.level(quarterPace, low, null, 0.25)).as("the pace alone").isEqualTo(DbUsageService.Level.WATCH);
        assertThat(DbUsageService.level(low, high, null, 0.5)).isEqualTo(DbUsageService.Level.WARNING);
        assertThat(DbUsageService.level(low, full, null, 0.5)).isEqualTo(DbUsageService.Level.CRITICAL);
        // the space counts too: past 1 GB nothing can be written any more
        assertThat(DbUsageService.level(low, low, DbUsageService.storageMeter(980, 1073.7), 0.5)).isEqualTo(DbUsageService.Level.CRITICAL);
    }

    @Test
    void warningsNameTheLimitAndWhatHappensPastIt() {
        DbUsageService.Meter low = DbUsageService.meter(100, 5000, 0.5);
        assertThat(DbUsageService.warnings(low, low, DbUsageService.storageMeter(50, 1073.7), 0.5, true)).isEmpty();

        List<String> transfer = DbUsageService.warnings(DbUsageService.meter(2600, 5000, 0.5), low, null, 0.5, true);
        assertThat(transfer).anyMatch(w -> w.contains("52%") && w.contains("transferului"));
        assertThat(transfer).anyMatch(w -> w.contains("La ritmul de pana acum") && w.contains("(5 GB pe luna)") && w.contains("(5,2 GB)"));

        assertThat(DbUsageService.warnings(DbUsageService.meter(5100, 5000, 0.9), low, null, 0.9, true))
                .anyMatch(w -> w.contains("Neon opreste baza de date"));
        assertThat(DbUsageService.warnings(low, low, DbUsageService.storageMeter(600, 1073.7), 0.5, true))
                .anyMatch(w -> w.contains("600 MB") && w.contains("refuza scrierile noi"));
        assertThat(DbUsageService.warnings(low, low, DbUsageService.storageMeter(1100, 1073.7), 0.5, true))
                .anyMatch(w -> w.contains("a ajuns la limita de spatiu"));
        assertThat(DbUsageService.warnings(low, low, null, 0.5, false)).anyMatch(w -> w.contains("Totalul lunii se incarca"));
    }

    @Test
    void sizesReadAsMegabytesUnderOneGigabyte() {
        assertThat(DbUsageService.size(0.5)).isEqualTo("0,5 MB");
        assertThat(DbUsageService.size(750)).isEqualTo("750 MB");
        assertThat(DbUsageService.size(1234)).isEqualTo("1,2 GB");
        assertThat(DbUsageService.size(5000)).isEqualTo("5 GB");
    }

    @Test
    void alertThresholdsAreRememberedAsText() {
        assertThat(DbUsageService.thresholdIndex(10)).isZero();
        assertThat(DbUsageService.thresholdIndex(50)).isEqualTo(1);
        assertThat(DbUsageService.thresholdIndex(80)).isEqualTo(2);
        assertThat(DbUsageService.thresholdIndex(140)).isEqualTo(3);

        Map<String, Integer> sent = new LinkedHashMap<>();
        sent.put("t", 2);
        sent.put("c", 0);
        sent.put("s", 1);
        assertThat(DbUsageService.parseAlerts(DbUsageService.formatAlerts(sent))).isEqualTo(sent);
        assertThat(DbUsageService.parseAlerts("t=x,c=1,,broken")).isEqualTo(Map.of("c", 1));
    }

    @Test
    void monthElapsedGoesFromZeroToOne() {
        assertThat(DbUsageService.monthElapsed(LocalDateTime.of(2026, 12, 1, 0, 0))).isZero();
        assertThat(DbUsageService.monthElapsed(LocalDateTime.of(2026, 12, 16, 12, 0))).isEqualTo(0.5);
    }

    // ---------- Database health: a failure that means "unreachable", not a wrong query ----------

    @Test
    void connectionFailuresAreToldApartFromQueryErrors() {
        assertThat(DatabaseHealth.isConnectionFailure(new SQLException("gone", "08006"))).isTrue();
        assertThat(DatabaseHealth.isConnectionFailure(new SQLException("quota", "53300"))).isTrue();
        assertThat(DatabaseHealth.isConnectionFailure(new RuntimeException(new ConnectException("refused")))).isTrue();
        assertThat(DatabaseHealth.isConnectionFailure(new SQLException("duplicate", "23505"))).isFalse();
        assertThat(DatabaseHealth.isConnectionFailure(new IllegalArgumentException("Pret invalid"))).isFalse();
    }

    // ---------- Status page incidents ----------

    @Test
    void incidentsAreGapsAndDatabaseFailures() {
        List<StatusService.Check> checks = new ArrayList<>();
        LocalDateTime at = NOON.minusMinutes(30);
        for (int i = 0; i < 10; i++) {
            checks.add(check(at.plusMinutes(i), true));
        }
        // the app was down 10 minutes, then the database failed for 3 checks
        for (int i = 20; i < 30; i++) {
            checks.add(check(at.plusMinutes(i), i < 23 ? false : true));
        }
        List<StatusService.Incident> incidents = StatusService.incidents(new StatusService.Before(Map.of(), List.of(), null, null),
                checks, NOON.minusDays(1), NOON);
        assertThat(incidents).extracting(StatusService.Incident::kind)
                .containsExactly("Baza de date nu a raspuns", "Aplicatia nu a raspuns (oprire sau repornire)");
        assertThat(incidents.get(0).minutes()).isEqualTo(3);
        assertThat(incidents.get(1).minutes()).isEqualTo(11);

        // still failing now
        checks.add(check(at.plusMinutes(30), false));
        assertThat(StatusService.incidents(new StatusService.Before(Map.of(), List.of(), null, null), checks, NOON.minusDays(1), NOON).get(0))
                .satisfies(incident -> {
                    assertThat(incident.kind()).isEqualTo("Baza de date nu raspunde");
                    assertThat(incident.end()).isNull();
                });
    }

    private static StatusService.Check check(LocalDateTime at, boolean ok) {
        return new StatusService.Check(at, ok, ok ? 3 : null, 10, 0, 20);
    }

    // ---------- SearchCache: the same list for every visitor, emptied by any change ----------

    @Test
    void searchCacheKeepsAnswersUntilAListingChanges() {
        SearchCache cache = new SearchCache(120, 40);
        AtomicInteger reads = new AtomicInteger();
        Map<String, String> params = new LinkedHashMap<>();
        params.put("sort", "ending");
        params.put("size", "50");

        ItemSearchService.Page first = cache.get(params, () -> page(reads.incrementAndGet()));
        // the same parameters in another order, with an empty one: the same answer, no second read
        Map<String, String> again = new LinkedHashMap<>();
        again.put("size", "50");
        again.put("q", " ");
        again.put("sort", "ending");
        assertThat(cache.get(again, () -> page(reads.incrementAndGet()))).isSameAs(first);
        assertThat(reads).hasValue(1);

        SearchCache.listingsChanged();
        assertThat(cache.get(params, () -> page(reads.incrementAndGet())).total()).isEqualTo(2);
        assertThat(reads).hasValue(2);
    }

    @Test
    void theCountyCountsAreKeptLikeTheSearchAnswers() {
        SearchCache cache = new SearchCache(120, 40);
        AtomicInteger reads = new AtomicInteger();
        assertThat(cache.value("counties", reads::incrementAndGet)).isEqualTo(1);
        assertThat(cache.value("counties", reads::incrementAndGet)).isEqualTo(1); // a home visit with nothing changed
        SearchCache.listingsChanged();
        assertThat(cache.value("counties", reads::incrementAndGet)).isEqualTo(2);
        assertThat(new SearchCache(0, 40).value("counties", () -> 7)).isEqualTo(7); // off in tests
    }

    @Test
    void anAnswerReadWhileAListingChangedIsNotKept() {
        SearchCache cache = new SearchCache(120, 40);
        AtomicInteger reads = new AtomicInteger();
        cache.get(Map.of("q", "ceas"), () -> {
            reads.incrementAndGet();
            SearchCache.listingsChanged(); // a bid committed while the database was read
            return page(1);
        });
        cache.get(Map.of("q", "ceas"), () -> page(reads.incrementAndGet()));
        assertThat(reads).hasValue(2);
    }

    @Test
    void searchCacheIsBoundedAndCanBeTurnedOff() {
        SearchCache small = new SearchCache(120, 2);
        small.get(Map.of("q", "a"), () -> page(1));
        small.get(Map.of("q", "b"), () -> page(1));
        small.get(Map.of("q", "c"), () -> page(1));
        assertThat(small.size()).isEqualTo(2);

        SearchCache off = new SearchCache(0, 40);
        AtomicInteger reads = new AtomicInteger();
        off.get(Map.of("q", "a"), () -> page(reads.incrementAndGet()));
        off.get(Map.of("q", "a"), () -> page(reads.incrementAndGet()));
        assertThat(reads).hasValue(2);
        assertThat(SearchCache.key(Map.of("b", "2", "a", " 1 "))).isEqualTo("{a=1, b=2}");
    }

    private static ItemSearchService.Page page(long total) {
        return new ItemSearchService.Page(List.of(), total, 0, 50, 1, Map.of(), total, Map.of(), Map.of(), null, false);
    }
}
