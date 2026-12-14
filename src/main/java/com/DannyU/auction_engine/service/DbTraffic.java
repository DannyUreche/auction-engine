package com.DannyU.auction_engine.service;

import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.LongAdder;

// Counts the bytes that travel between the app and PostgreSQL, measured on the database sockets themselves
// (config.CountingSocketFactory), so TLS and protocol overhead are included: close to what Neon bills as network
// transfer (its free plan allows 5 GB out of the database per month). Every byte is credited to a source: the HTTP
// route or the scheduled job whose scope is open on the thread (config.DbTrafficObservationHandler), otherwise the
// kind of thread (startup, connection pool, background tasks). The counters live here, statically, because the
// JDBC driver creates the sockets itself, outside Spring; DbUsageService stores them in the database now and then.
public final class DbTraffic {

    private DbTraffic() {
    }

    // The bytes of one request or one job run, filled while its scope is open on a thread
    public static final class Tally {
        private final AtomicLong received = new AtomicLong();
        private final AtomicLong sent = new AtomicLong();

        public long received() {
            return received.get();
        }

        public long sent() {
            return sent.get();
        }
    }

    // Bytes and units of work of one source that are not stored in the database yet
    public record Totals(long received, long sent, long calls) {
        Totals plus(Totals other) {
            return new Totals(received + other.received, sent + other.sent, calls + other.calls);
        }
    }

    private record Counters(LongAdder received, LongAdder sent, LongAdder calls) {
        Counters() {
            this(new LongAdder(), new LongAdder(), new LongAdder());
        }
    }

    private static final LongAdder RECEIVED = new LongAdder();
    private static final LongAdder SENT = new LongAdder();
    private static final ConcurrentHashMap<String, Counters> PENDING = new ConcurrentHashMap<>();
    private static final ThreadLocal<Tally> CURRENT = new ThreadLocal<>();
    private static final ThreadLocal<String> THREAD_SOURCE = ThreadLocal.withInitial(() -> threadSource(Thread.currentThread().getName()));

    private static volatile long lastReceivedAt;
    private static volatile long lastVisitorAt;

    // ---------- Called by the counting socket streams ----------

    static void received(int bytes) {
        RECEIVED.add(bytes);
        lastReceivedAt = System.currentTimeMillis();
        Tally tally = CURRENT.get();
        if (tally != null) {
            tally.received.addAndGet(bytes);
        } else {
            counters(THREAD_SOURCE.get()).received.add(bytes);
        }
    }

    static void sent(int bytes) {
        SENT.add(bytes);
        Tally tally = CURRENT.get();
        if (tally != null) {
            tally.sent.addAndGet(bytes);
        } else {
            counters(THREAD_SOURCE.get()).sent.add(bytes);
        }
    }

    // Public entry points for the socket wrapper in the config package
    public static void countReceived(int bytes) {
        if (bytes > 0) {
            received(bytes);
        }
    }

    public static void countSent(int bytes) {
        if (bytes > 0) {
            sent(bytes);
        }
    }

    // ---------- Scopes ----------

    // Makes the tally the current one on this thread; returns the previous one, for restore()
    public static Tally open(Tally tally) {
        Tally previous = CURRENT.get();
        CURRENT.set(tally);
        return previous;
    }

    public static void restore(Tally previous) {
        if (previous == null) {
            CURRENT.remove();
        } else {
            CURRENT.set(previous);
        }
    }

    // A finished request or job run; only work that used the database is kept
    public static void record(String source, Tally tally, boolean visitor) {
        if (tally == null || tally.received() + tally.sent() == 0) {
            return;
        }
        Counters counters = counters(source);
        counters.received.add(tally.received());
        counters.sent.add(tally.sent());
        counters.calls.increment();
        if (visitor) {
            lastVisitorAt = System.currentTimeMillis();
        }
    }

    private static Counters counters(String source) {
        return PENDING.computeIfAbsent(source, key -> new Counters());
    }

    // ---------- Reading ----------

    public static long totalReceived() {
        return RECEIVED.sum();
    }

    public static long totalSent() {
        return SENT.sum();
    }

    // When the database last sent the app anything (0 = never since the start)
    public static long lastReceivedAt() {
        return lastReceivedAt;
    }

    // When a visitor's request last needed the database (0 = never since the start)
    public static long lastVisitorAt() {
        return lastVisitorAt;
    }

    // What is not stored yet, without resetting it
    public static Map<String, Totals> pending() {
        Map<String, Totals> copy = new HashMap<>();
        PENDING.forEach((source, c) -> {
            Totals totals = new Totals(c.received.sum(), c.sent.sum(), c.calls.sum());
            if (totals.received() + totals.sent() + totals.calls() > 0) {
                copy.put(source, totals);
            }
        });
        return copy;
    }

    // Takes what is not stored yet and resets it (a byte counted meanwhile lands in the next drain)
    public static Map<String, Totals> drain() {
        Map<String, Totals> taken = new HashMap<>();
        PENDING.forEach((source, c) -> {
            Totals totals = new Totals(c.received.sumThenReset(), c.sent.sumThenReset(), c.calls.sumThenReset());
            if (totals.received() + totals.sent() + totals.calls() > 0) {
                taken.merge(source, totals, Totals::plus);
            }
        });
        return taken;
    }

    // Puts back what could not be stored (the database didn't answer)
    public static void putBack(Map<String, Totals> totals) {
        totals.forEach((source, t) -> {
            Counters c = counters(source);
            c.received.add(t.received());
            c.sent.add(t.sent());
            c.calls.add(t.calls());
        });
    }

    // Threads outside a request or a scheduled job: named by what they do
    static String threadSource(String thread) {
        if (thread.equals("main") || thread.startsWith("restartedMain")) {
            return "Pornirea aplicatiei";
        }
        if (thread.startsWith("HikariPool") || thread.contains("connection adder") || thread.contains("housekeeper")) {
            return "Conexiuni noi la baza";
        }
        if (thread.startsWith("task-")) {
            return "Sarcini in fundal (emailuri, notificari push)";
        }
        if (thread.startsWith("scheduling-")) {
            return "Joburi programate (altele)";
        }
        if (thread.startsWith("http-nio") || thread.startsWith("tomcat")) {
            return "Cereri HTTP (altele)";
        }
        if (thread.startsWith("SpringApplicationShutdownHook") || thread.contains("Shutdown")) {
            return "Oprirea aplicatiei";
        }
        return "Fir " + thread.replaceAll("[-_ ]?\\d+$", "");
    }
}
