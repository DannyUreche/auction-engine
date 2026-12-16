package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.config.DatabaseStartupCheck;
import lombok.extern.slf4j.Slf4j;
import org.flywaydb.core.Flyway;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.boot.flyway.autoconfigure.FlywayMigrationStrategy;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

// Whether the database can be used: it answered and the startup work ran (the Flyway migrations, the copies the
// services keep in memory, the backfills). Normally all of it happens while the app starts. When the database was down
// at that moment (DatabaseStartupCheck) the app starts anyway: the migrations wait here, DatabaseGateFilter answers 503
// for the API, the background jobs and the status/usage writers leave the database alone, and a plain connection is
// tried every 30 s. Once one works the migrations run, `Ready` is published (each service loads what it keeps in
// memory) and the API opens. While the database is down this costs one refused connection every 30 s: Neon doesn't
// start a project it stopped for the month, and a database that was only asleep is up after the first try.
@Slf4j
@Component
public class DatabaseStartup implements FlywayMigrationStrategy {

    // Published once the database can be used: when the app has started, or later when the database answers again.
    // Listeners must catch their own errors: one that throws would stop the ones after it.
    public record Ready() {
    }

    // A migration that fails for another reason than the connection (a broken script) is tried again only every hour:
    // each attempt wakes the database
    static final long RETRY_AFTER_ERROR_MILLIS = 60 * 60_000;
    private static final long LOG_EVERY_MILLIS = 60 * 60_000;

    private final ApplicationEventPublisher events;
    private final String url;
    private final String username;
    private final String password;
    private volatile boolean ready;
    private Flyway pendingFlyway;
    private long nextTryAt;
    private long loggedAt;

    public DatabaseStartup(ApplicationEventPublisher events,
                           @Value("${" + DatabaseStartupCheck.DOWN_AT_START + ":false}") boolean downAtStart,
                           @Value("${spring.datasource.url:}") String url,
                           @Value("${spring.datasource.username:}") String username,
                           @Value("${spring.datasource.password:}") String password) {
        this.events = events;
        this.url = url;
        this.username = username;
        this.password = password;
        this.ready = !downAtStart;
        this.loggedAt = System.currentTimeMillis(); // DatabaseStartupCheck has just said it
    }

    public boolean ready() {
        return ready;
    }

    // Flyway's migration at startup (FlywayMigrationInitializer): now, or once the database answers
    @Override
    public synchronized void migrate(Flyway flyway) {
        if (ready) {
            flyway.migrate();
        } else {
            pendingFlyway = flyway;
        }
    }

    @EventListener(ApplicationReadyEvent.class)
    @Order(0)
    public void started() {
        if (ready) {
            publishReady();
        }
    }

    @Scheduled(fixedDelayString = "${app.db.retry-millis:30000}", initialDelayString = "${app.db.retry-millis:30000}")
    public void retry() {
        if (!ready && System.currentTimeMillis() >= nextTryAt) {
            tryNow();
        }
    }

    // One attempt: connect, migrate, open the API. True when the database can be used now.
    public synchronized boolean tryNow() {
        if (ready) {
            return true;
        }
        String problem = DatabaseStartupCheck.problem(url, username, password);
        if (problem != null) {
            long now = System.currentTimeMillis();
            if (now - loggedAt >= LOG_EVERY_MILLIS) {
                loggedAt = now;
                log.warn("The database still can't be reached ({}): trying again every 30 s", problem);
            }
            return false;
        }
        try {
            if (pendingFlyway != null) {
                pendingFlyway.migrate();
                pendingFlyway = null;
            }
        } catch (RuntimeException e) {
            if (!DatabaseHealth.isConnectionFailure(e)) {
                nextTryAt = System.currentTimeMillis() + RETRY_AFTER_ERROR_MILLIS;
            }
            log.error("The database answers again but the migrations failed", e);
            return false;
        }
        ready = true;
        log.info("The database answers again: migrations done, the API is open");
        publishReady();
        return true;
    }

    private void publishReady() {
        try {
            events.publishEvent(new Ready());
        } catch (RuntimeException e) {
            log.warn("Startup work with the database failed: {}", e.getMessage());
        }
    }
}
