package com.DannyU.auction_engine.service;

import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.function.Supplier;

// Every timer that touches the database, in one place, each behind its own QuietGate. The free database (Neon) sleeps
// 5 minutes after its last query and is billed by the hours it is awake (100 CU-hours a month = 400 hours at the
// smallest size, out of 744): timers that asked "anything to do?" every 15 s kept it awake around the clock, which
// would have stopped it around the 17th of every month. So, when nobody is using the site, a job touches the database
// only when it knows it has work: the next auction start/end, campaign start/end or order deadline (each job reads
// its next moment after a run), or after its safety interval. While visitors keep the database awake anyway, the jobs
// run at their usual pace (that costs a few hundred bytes, no extra hours).
// The gate is checked here, outside the services: a @Transactional method takes a connection before its first line,
// and that alone wakes the database.
// When the month's compute budget runs low, quiet wake-ups are spaced out (DbUsageService.Level): auctions that end
// while nobody is on the site are then closed a little later (never their result: bids are refused after the end).
// None of them runs while the database is unavailable since startup (DatabaseStartup); the first runs after it answers
// close what ended meanwhile.
@Slf4j
@Component
public class BackgroundJobs {

    private final AuctionScheduler auctions;
    private final CampaignService campaigns;
    private final OrderService orders;
    private final PhotoOptimizer photos;
    private final AiModerationService moderation;
    private final ListingModerator moderator;
    private final ExchangeRateService rates;
    private final DbUsageService usage;
    private final DbCleanupService cleanup;
    private final DbEconomy economy;
    private final DatabaseStartup startup;
    private final boolean enabled;

    private final QuietGate auctionGate = new QuietGate(Duration.ofHours(6));
    private final QuietGate campaignGate = new QuietGate(Duration.ofHours(12));
    private final QuietGate orderGate = new QuietGate(Duration.ofHours(6));
    private long lastCampaignRun;
    private long lastOrderRun;
    private long lastModerationRun;
    private boolean photosDone;
    private LocalDate cleanedOn;

    public BackgroundJobs(AuctionScheduler auctions, CampaignService campaigns, OrderService orders, PhotoOptimizer photos,
                          AiModerationService moderation, ListingModerator moderator, ExchangeRateService rates,
                          DbUsageService usage, DbCleanupService cleanup, DbEconomy economy, DatabaseStartup startup,
                          @Value("${app.jobs.enabled:true}") boolean enabled) {
        this.auctions = auctions;
        this.campaigns = campaigns;
        this.orders = orders;
        this.photos = photos;
        this.moderation = moderation;
        this.moderator = moderator;
        this.rates = rates;
        this.usage = usage;
        this.cleanup = cleanup;
        this.economy = economy;
        this.startup = startup;
        this.enabled = enabled;
    }

    // How far apart quiet wake-ups (nobody on the site) must be, by how much of the month's budget is used
    Duration quietGap() {
        return switch (usage.currentLevel()) {
            case OK -> Duration.ZERO;
            case WATCH -> Duration.ofMinutes(5);
            case WARNING -> Duration.ofMinutes(20);
            case CRITICAL -> Duration.ofMinutes(60);
        };
    }

    // ---------- Auctions: start, Dutch prices, end (every 15 s) ----------

    @Scheduled(fixedDelay = 15_000, initialDelay = 15_000)
    public void auctions() {
        if (!enabled || !startup.ready()) {
            return;
        }
        LocalDateTime now = LocalDateTime.now();
        boolean visitors = usage.visitorsActive();
        if (!auctionGate.open(now, visitors, quietGap())) {
            return;
        }
        LocalDateTime next = runDue("auctions", now, () -> {
            auctions.openScheduledAuctions();
            // The listings and the item page work the Dutch price out themselves; the stored one only matters for
            // sorting and filtering, so it is brought up to date while someone is looking
            if (visitors) {
                auctions.lowerDutchPrices();
            }
            auctions.closeExpiredAuctions();
            return auctions.nextDue();
        });
        auctionGate.ran(now, retryIfPast(now, next));
    }

    // ---------- Campaigns (every minute, UTC like the campaigns themselves) ----------

    @Scheduled(fixedDelay = 15_000, initialDelay = 30_000)
    public void campaigns() {
        if (!enabled || !startup.ready()) {
            return;
        }
        LocalDateTime now = CampaignService.now();
        boolean visitors = usage.visitorsActive() && System.currentTimeMillis() - lastCampaignRun >= 60_000;
        if (!campaignGate.open(now, visitors, quietGap())) {
            return;
        }
        lastCampaignRun = System.currentTimeMillis();
        LocalDateTime next = runDue("campaigns", now, () -> {
            campaigns.tick();
            return campaigns.nextDue();
        });
        campaignGate.ran(now, retryIfPast(now, next));
    }

    // ---------- Order deadlines (every 10 minutes) ----------

    @Scheduled(fixedDelay = 60_000, initialDelay = 45_000)
    public void orders() {
        if (!enabled || !startup.ready()) {
            return;
        }
        LocalDateTime now = LocalDateTime.now();
        boolean visitors = usage.visitorsActive() && System.currentTimeMillis() - lastOrderRun >= 10 * 60_000;
        if (!orderGate.open(now, visitors, quietGap())) {
            return;
        }
        lastOrderRun = System.currentTimeMillis();
        LocalDateTime next = runDue("orders", now, () -> {
            orders.applyDeadlines();
            return orders.nextDeadline();
        });
        orderGate.ran(now, retryIfPast(now, next));
    }

    // ---------- Work that can wait for visitors ----------

    // Old photos to slim down (until none is left), new listings for the AI to check (only when it is on), the
    // exchange rates fetched since the last save, the daily cleanup
    @Scheduled(fixedDelay = 60_000, initialDelay = 60_000)
    public void whileAwake() {
        if (!enabled || !startup.ready() || !usage.visitorsActive()) {
            return;
        }
        // slimming reads whole photos out of the database: it waits while the site saves transfer
        if (!photosDone && !economy.active()) {
            Boolean more = run("photos", photos::optimizeStoredPhotos);
            photosDone = Boolean.FALSE.equals(more);
        }
        if (moderator.isEnabled() && System.currentTimeMillis() - lastModerationRun >= 90_000) {
            lastModerationRun = System.currentTimeMillis();
            run("moderation", moderation::checkNewListings);
        }
        if (rates.hasUnsaved()) {
            run("rates", () -> {
                rates.saveFetched();
                return null;
            });
        }
        LocalDate today = LocalDate.now(ZoneOffset.UTC);
        if (!today.equals(cleanedOn)) {
            cleanedOn = today;
            run("cleanup", () -> cleanup.run(null));
        }
        // the database's size for the warnings (at most twice a day)
        run("storage", () -> {
            usage.checkStorage();
            return null;
        });
    }

    // ---------- Exchange rates (banks only, no database) ----------

    // On a thread of its own: five bank servers are asked one after the other, and a slow one must not hold up the
    // scheduler's thread, which also closes the auctions
    private final java.util.concurrent.ExecutorService network = java.util.concurrent.Executors.newSingleThreadExecutor(task -> {
        Thread thread = new Thread(task, "exchange-rates");
        thread.setDaemon(true);
        return thread;
    });
    private final java.util.concurrent.atomic.AtomicBoolean ratesRunning = new java.util.concurrent.atomic.AtomicBoolean();

    @Scheduled(fixedDelay = 30 * 60_000, initialDelay = 20_000)
    public void exchangeRates() {
        if (enabled && ratesRunning.compareAndSet(false, true)) {
            network.execute(() -> {
                try {
                    run("exchange rates", () -> {
                        rates.refresh();
                        return null;
                    });
                } finally {
                    ratesRunning.set(false);
                }
            });
        }
    }

    // A job that fails (or leaves work that was already due) is tried again in a minute, not every 15 s
    static LocalDateTime retryIfPast(LocalDateTime now, LocalDateTime next) {
        return next != null && !next.isAfter(now) ? now.plusMinutes(1) : next;
    }

    private static <T> T run(String job, Supplier<T> work) {
        try {
            return work.get();
        } catch (RuntimeException e) {
            log.warn("Background job {} failed: {}", job, e.getMessage());
            return null;
        }
    }

    // A gated job returns when it is needed next; a failed run is tried again in a minute (null would mean "nothing
    // to do until the safety interval")
    private static LocalDateTime runDue(String job, LocalDateTime now, Supplier<LocalDateTime> work) {
        try {
            return work.get();
        } catch (RuntimeException e) {
            log.warn("Background job {} failed: {}", job, e.getMessage());
            return now.plusMinutes(1);
        }
    }
}
