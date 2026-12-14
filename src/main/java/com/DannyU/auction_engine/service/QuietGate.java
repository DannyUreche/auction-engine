package com.DannyU.auction_engine.service;

import java.time.Duration;
import java.time.LocalDateTime;

// Decides whether a background job may touch the database now. The free database (Neon) is billed by the hours it is
// awake and falls asleep 5 minutes after the last query, so a job that asks "anything to do?" every 15 seconds keeps
// it awake all month: 744 h x 0.25 CU = 186 CU-hours, while the free plan has 100. A job runs when:
//   - a visitor's request used the database in the last few minutes (it is awake anyway, the job costs nothing extra),
//   - the moment it said it is needed next has come (e.g. the first auction that ends), or it doesn't know it yet,
//   - its safety interval has passed since it last ran.
// Times are whatever clock the job uses for its own data (LocalDateTime, like the rest of the code).
public class QuietGate {

    private final Duration safety;
    private LocalDateTime dueAt;     // null = not known yet: run
    private LocalDateTime lastRunAt;

    public QuietGate(Duration safety) {
        this.safety = safety;
    }

    public boolean open(LocalDateTime now, boolean visitorsActive) {
        return open(now, visitorsActive, Duration.ZERO);
    }

    // quietGap: without visitors, a due run waits until at least this long after the previous run (more work is then
    // done in one wake-up; used when the month's compute budget runs low)
    public synchronized boolean open(LocalDateTime now, boolean visitorsActive, Duration quietGap) {
        if (visitorsActive || dueAt == null || lastRunAt == null || !now.isBefore(lastRunAt.plus(safety))) {
            return true;
        }
        return !now.isBefore(dueAt) && !now.isBefore(lastRunAt.plus(quietGap));
    }

    // After a run: when the job is needed again at the latest (null = only with visitors or after the safety interval)
    public synchronized void ran(LocalDateTime now, LocalDateTime nextDue) {
        lastRunAt = now;
        dueAt = nextDue == null ? LocalDateTime.MAX : nextDue;
    }

    // Something changed that the job must look at soon (e.g. a new listing that ends earlier than all the others)
    public synchronized void wake() {
        dueAt = null;
    }
}
