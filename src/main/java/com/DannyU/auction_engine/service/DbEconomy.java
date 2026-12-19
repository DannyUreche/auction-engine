package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.config.ClientIp;
import com.DannyU.auction_engine.repository.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.atomic.AtomicLong;

// The database's economy mode. Neon's free plan stops the database for the rest of the month once 5 GB have left it
// (it did on 2026-12-13), and most of that transfer is public reads: a scraper or a client stuck in a loop can ask for
// lists the cache doesn't hold far faster than the month allows, and a limit per address can't stop it without also
// stopping a class that shares one Wi-Fi. So the site watches the whole: when the database sent much more in the last
// hour than the month's pace allows, or 90% of the month's transfer is used, it saves - cached answers live longer,
// the background photo slimming waits, and the heavy public reads the cache can't answer (searches it doesn't know,
// the old full lists, profiles, seller lists, chain checks) share a small allowance per minute for the whole site;
// past it they get 429 for a minute instead of the database stopping for weeks. Admins are never limited, see it in
// the "Baza de date" tab and get an email when it starts by itself. Decided from memory only (no query).
@Slf4j
@Service
public class DbEconomy {

    public enum Mode { AUTO, ON, OFF }

    // since: when the automatic mode started (null when it isn't on by itself)
    public record Status(boolean active, Mode mode, String reason, LocalDateTime since, double lastHourMb, double hourLimitMb,
                         double hourFactor, int heavyReadsPerMinute, long refused) {
    }

    // The automatic mode started (emailed to the admins off the scheduler's thread)
    public record Started(String reason) {
    }

    public static class Busy extends RuntimeException {
        public Busy(String message) {
            super(message);
        }
    }

    static final String MESSAGE = "Site-ul economiseste acum baza de date si sunt prea multe cautari in acelasi timp. "
            + "Incearca din nou peste un minut.";
    static final long WINDOW_MILLIS = 3_600_000;
    static final long MIN_ACTIVE_MILLIS = 15 * 60_000;
    static final double NEARLY_USED_PERCENT = 90;
    static final long EMAIL_GAP_MILLIS = 6 * 3_600_000L;

    private final DbUsageService usage;
    private final SearchCache searchCache;
    private final ApplicationEventPublisher events;
    private final EmailService emailService;
    private final AdminAccess adminAccess;
    private final UserRepository userRepository;
    private final boolean auto;
    private final double hourFactor;
    private final double budgetMb;
    private final int perMinute;

    // {when, bytes received from the database since the start}, the last hour of them
    private final Deque<long[]> samples = new ArrayDeque<>();
    private volatile Mode mode = Mode.AUTO;
    private volatile boolean autoActive;
    private volatile long autoSince;
    private volatile String reason;
    private volatile double lastHourMb;
    private long lastEmailAt;
    private double tokens;
    private long tokensAt;
    private final AtomicLong refused = new AtomicLong();

    public DbEconomy(DbUsageService usage, SearchCache searchCache, ApplicationEventPublisher events, EmailService emailService,
                     AdminAccess adminAccess, UserRepository userRepository,
                     @Value("${app.db.economy.auto:true}") boolean auto,
                     @Value("${app.db.economy.hour-factor:8}") double hourFactor,
                     @Value("${app.db.transfer-budget-mb:5000}") double budgetMb,
                     @Value("${app.db.economy.heavy-reads-per-minute:30}") int perMinute) {
        this.usage = usage;
        this.searchCache = searchCache;
        this.events = events;
        this.emailService = emailService;
        this.adminAccess = adminAccess;
        this.userRepository = userRepository;
        this.auto = auto;
        this.hourFactor = hourFactor;
        this.budgetMb = budgetMb;
        this.perMinute = Math.max(1, perMinute);
    }

    public boolean active() {
        return mode == Mode.ON || (mode == Mode.AUTO && autoActive);
    }

    // ---------- Deciding (every 30 s, from memory) ----------

    @Scheduled(fixedRate = 30_000, initialDelay = 30_000)
    public void check() {
        double percent;
        try {
            percent = usage.transferPercent();
        } catch (RuntimeException e) {
            percent = 0;
        }
        decide(System.currentTimeMillis(), DbTraffic.totalReceived(), percent);
    }

    // The month's pace per hour, times the factor: 5000 MB / 744 h x 8 = ~54 MB in an hour
    double hourLimitMb(long now) {
        YearMonth month = YearMonth.from(LocalDateTime.ofEpochSecond(now / 1000, 0, ZoneOffset.UTC));
        return budgetMb / (month.lengthOfMonth() * 24.0) * hourFactor;
    }

    synchronized void decide(long now, long receivedTotal, double transferPercent) {
        samples.addLast(new long[]{now, receivedTotal});
        while (samples.size() > 1 && samples.peekFirst()[0] < now - WINDOW_MILLIS) {
            samples.pollFirst();
        }
        lastHourMb = (receivedTotal - samples.peekFirst()[1]) / 1e6;
        double limit = hourLimitMb(now);
        boolean wasActive = active();
        String why = null;
        if (lastHourMb >= limit) {
            why = String.format(java.util.Locale.ROOT, "In ultima ora baza de date a trimis %.0f MB, peste limita de %.0f MB pe ora"
                    + " (de %.0f ori ritmul care incape in bugetul lunii).", lastHourMb, limit, hourFactor);
        } else if (transferPercent >= NEARLY_USED_PERCENT) {
            why = String.format(java.util.Locale.ROOT, "S-a folosit deja %.0f%% din transferul lunii.", transferPercent);
        }
        if (auto && why != null) {
            if (!autoActive) {
                autoActive = true;
                autoSince = now;
                log.warn("Database economy mode on: {}", why);
                if (mode == Mode.AUTO && now - lastEmailAt >= EMAIL_GAP_MILLIS) {
                    lastEmailAt = now;
                    events.publishEvent(new Started(why));
                }
            }
            reason = why;
        } else if (autoActive && (!auto || (now - autoSince >= MIN_ACTIVE_MILLIS && lastHourMb < limit / 2))) {
            // back under half the limit (the hour still holds the burst for a while after it ended)
            autoActive = false;
            reason = null;
            log.info("Database economy mode off");
        }
        if (active() && !wasActive) {
            fillBucket(now);
        }
        searchCache.stretch(active());
    }

    // ---------- Admin ----------

    public synchronized void setMode(Mode newMode) {
        boolean wasActive = active();
        mode = newMode;
        if (active() && !wasActive) {
            fillBucket(System.currentTimeMillis());
        }
        searchCache.stretch(active());
    }

    public synchronized Status status() {
        String why = mode == Mode.ON ? "Pornit de un administrator." : mode == Mode.OFF ? "Oprit de un administrator." : reason;
        return new Status(active(), mode, active() || mode == Mode.OFF ? why : null,
                mode == Mode.AUTO && autoActive ? LocalDateTime.ofEpochSecond(autoSince / 1000, 0, ZoneOffset.UTC) : null,
                Math.round(lastHourMb * 10) / 10.0, Math.round(hourLimitMb(System.currentTimeMillis()) * 10) / 10.0, hourFactor,
                perMinute, refused.get());
    }

    // ---------- The heavy public reads ----------

    // Called before a heavy public read reaches the database (inside the cache's loader, so a cached answer costs
    // nothing). Only requests that came through Cloudflare count: locally, in CI and in the load test there are none.
    public void heavyRead() {
        if (!active()) {
            return;
        }
        HttpServletRequest request = currentRequest();
        if (request == null || ClientIp.cloudflare(request) == null || isAdmin()) {
            return;
        }
        if (!take(System.currentTimeMillis())) {
            refused.incrementAndGet();
            throw new Busy(MESSAGE);
        }
    }

    // perMinute reads a minute for the whole site, refilled continuously (a burst of perMinute right away)
    synchronized boolean take(long now) {
        // (a clock set back must not take tokens away)
        tokens = Math.min(perMinute, tokens + Math.max(0, now - tokensAt) * perMinute / 60_000.0);
        tokensAt = now;
        if (tokens >= 1) {
            tokens -= 1;
            return true;
        }
        return false;
    }

    private void fillBucket(long now) {
        tokens = perMinute;
        tokensAt = now;
    }

    private static HttpServletRequest currentRequest() {
        return RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes ? attributes.getRequest() : null;
    }

    private static boolean isAdmin() {
        Authentication authentication = SecurityContextHolder.getContext().getAuthentication();
        return authentication != null && authentication.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_ADMIN".equals(authority.getAuthority()));
    }

    // ---------- Telling the admins ----------

    @Async
    @EventListener
    public void onStarted(Started started) {
        EmailLetter letter = EmailLetter.to(null)
                .kicker("BAZA DE DATE")
                .stamp("MOD ECONOMIC")
                .title("Site-ul a trecut singur in modul economic")
                .paragraph(started.reason())
                .paragraph("Cat timp e pornit, cautarile si listele grele pe care cache-ul nu le stie au impreuna "
                        + perMinute + " de cereri pe minut pentru tot site-ul (peste ele vizitatorii primesc un mesaj sa incerce peste "
                        + "un minut), raspunsurile din cache tin 10 minute, iar micsorarea pozelor vechi asteapta. Administratorii nu "
                        + "sunt limitati. Se opreste singur dupa cel putin 15 minute, cand ultima ora coboara sub jumatate din limita "
                        + "(daca a pornit la 90% din transferul lunii, tine pana la luna urmatoare).")
                .note("Daca e un robot, in tab-ul „Baza de date” vezi rutele care au consumat cel mai mult azi. Poti porni sau opri "
                        + "modul economic de mana tot de acolo.")
                .button("Vezi consumul", emailService.link("/admin?tab=db"))
                .reason("Primesti acest email pentru ca esti administrator pe Licitatii.live.");
        for (String username : adminAccess.usernames()) {
            userRepository.findByUsername(username).filter(admin -> !admin.isBlocked()).ifPresent(admin ->
                    emailService.send(admin.getEmail(), "Mod economic: baza de date trimite prea mult - Licitatii.live", letter));
        }
    }
}
