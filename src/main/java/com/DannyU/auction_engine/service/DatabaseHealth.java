package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.repository.DatabaseProbe;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

// Whether the database works, judged mostly from what the app already sees instead of asking it every time: the
// health check (/api/health) is called by Render every few seconds and by the keep-alive job every 10 minutes, and a
// query each time kept the free database awake all month (it is billed by the hours it is awake). It answers from
// the app's own traffic: the database answered recently and nothing failed since -> ok. It asks the database itself
// (SELECT 1) only when it hasn't been used for `probe-minutes`, or after a failure, at most once a minute.
@Component
public class DatabaseHealth {

    private final DatabaseProbe probe;
    private final DatabaseStartup startup;
    private final long probeEveryMillis;

    private volatile long lastFailureAt;
    private volatile long lastProbeAt;
    private volatile Integer lastProbeMs;

    public DatabaseHealth(DatabaseProbe probe, DatabaseStartup startup, @Value("${app.health.db-probe-minutes:360}") long probeMinutes) {
        this.probe = probe;
        this.startup = startup;
        this.probeEveryMillis = Math.max(1, probeMinutes) * 60_000;
    }

    // A request or job couldn't reach the database (GlobalExceptionHandler, failed probes)
    public void failed() {
        lastFailureAt = System.currentTimeMillis();
    }

    // The database can be used (DatabaseStartup) and answered after the last failure (or never failed)
    public boolean ok() {
        return startup.ready() && (lastFailureAt == 0 || DbTraffic.lastReceivedAt() > lastFailureAt);
    }

    public long lastFailureAt() {
        return lastFailureAt;
    }

    public Integer lastProbeMs() {
        return lastProbeMs;
    }

    // For /api/health: ok when the database answered within probe-minutes and nothing failed since, otherwise one
    // SELECT 1 (which wakes it up if it sleeps). Not while it is unavailable since startup: DatabaseStartup tries then.
    public boolean check() {
        if (!startup.ready()) {
            return false;
        }
        long now = System.currentTimeMillis();
        long lastAnswer = DbTraffic.lastReceivedAt();
        if (lastAnswer > 0 && now - lastAnswer < probeEveryMillis && ok()) {
            return true;
        }
        if (now - lastProbeAt < 60_000) {
            return ok() && lastAnswer > 0;
        }
        lastProbeAt = now;
        long started = System.nanoTime();
        try {
            probe.ping();
            lastProbeMs = (int) ((System.nanoTime() - started) / 1_000_000);
            return true;
        } catch (RuntimeException e) {
            failed();
            return false;
        }
    }

    // Exceptions that mean the database could not be reached (not a wrong query): connection refused or dropped, the
    // pool timing out, Neon's compute stopped (SQL states 08xxx connection, 53xxx insufficient resources, 57P xx shutdown)
    public static boolean isConnectionFailure(Throwable error) {
        for (Throwable t = error; t != null; t = t.getCause() == t ? null : t.getCause()) {
            if (t instanceof java.sql.SQLTransientConnectionException || t instanceof java.net.ConnectException
                    || t instanceof org.springframework.transaction.CannotCreateTransactionException
                    || t instanceof org.springframework.dao.DataAccessResourceFailureException
                    || t instanceof org.hibernate.exception.JDBCConnectionException) {
                return true;
            }
            if (t instanceof java.sql.SQLException sql && sql.getSQLState() != null
                    && (sql.getSQLState().startsWith("08") || sql.getSQLState().startsWith("53") || sql.getSQLState().startsWith("57P"))) {
                return true;
            }
        }
        return false;
    }
}
