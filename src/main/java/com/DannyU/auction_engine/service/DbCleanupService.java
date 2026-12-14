package com.DannyU.auction_engine.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;

// Keeps the database small: deletes rows that nobody can see or use any more. Runs once a day (BackgroundJobs, while
// visitors keep the database awake) and from the admin page. Each rule is one DELETE that sends back only a count, so
// a run moves almost nothing out of the database. Never touched: bids (hash chain), money, orders, offers, reviews,
// chat, moderation decisions (the DSA asks to keep them), the audit log, feedback.
@Slf4j
@Service
@RequiredArgsConstructor
public class DbCleanupService {

    private final JdbcTemplate jdbc;
    private final ImageCache imageCache;

    public record Rule(String label, String keep, int deleted) {
    }

    public record Result(LocalDateTime at, String by, List<Rule> rules, int deleted) {
    }

    private volatile Result last;

    // label, what is kept, DELETE with one parameter: the cutoff (UTC)
    private record Step(String label, String keep, int days, String sql) {
    }

    static final List<Step> STEPS = List.of(
            new Step("Linkuri de resetare a parolei", "doar cele valabile", 1,
                    "DELETE FROM password_reset_tokens WHERE used OR expires_at < ?"),
            new Step("Linkuri de confirmare a emailului", "doar cele valabile", 1,
                    "DELETE FROM email_verification_tokens WHERE used OR expires_at < ?"),
            new Step("Coduri de intrare pe email", "doar cele valabile", 1,
                    "DELETE FROM email_login_codes WHERE expires_at < ?"),
            new Step("Notificari citite", "ultimele 90 de zile (deciziile de moderare raman)", 90,
                    "DELETE FROM notifications WHERE read AND type <> 'MODERATION' AND created_at < ?"),
            new Step("Vizite pentru recomandari", "ultimele 90 de zile (cele vechi nu mai conteaza)", 90,
                    "DELETE FROM item_views WHERE last_seen < ?"),
            new Step("Verificari pentru pagina de stare", "ultimele 14 zile", 14,
                    "DELETE FROM status_checks WHERE checked_at < ?"),
            new Step("Erori rezolvate", "ultimele 30 de zile", 30,
                    "DELETE FROM app_errors WHERE resolved AND last_seen < ?"),
            new Step("Consumul bazei de date pe surse", "ultimele 180 de zile", 180,
                    "DELETE FROM db_traffic WHERE day < CAST(? AS date)"),
            new Step("Orele de functionare ale bazei de date", "ultimele 400 de zile", 400,
                    "DELETE FROM db_awake WHERE day < CAST(? AS date)"));

    // Photos that no listing uses any more (older than 2 days, so an upload in progress is never caught)
    static final String UNUSED_PHOTOS = """
            DELETE FROM item_images i WHERE created_at < ?
              AND NOT EXISTS (SELECT 1 FROM item_photos p WHERE p.image_filename = i.filename)
            RETURNING filename""";

    // by = the admin who asked, null = the daily run
    public synchronized Result run(String by) {
        LocalDateTime now = LocalDateTime.now(ZoneOffset.UTC);
        List<Rule> rules = new ArrayList<>();
        int total = 0;
        for (Step step : STEPS) {
            int deleted = jdbc.update(step.sql(), Timestamp.valueOf(now.minusDays(step.days())));
            rules.add(new Rule(step.label(), step.keep(), deleted));
            total += deleted;
        }
        List<String> photos = jdbc.queryForList(UNUSED_PHOTOS, String.class, Timestamp.valueOf(now.minusDays(2)));
        photos.forEach(imageCache::evict);
        rules.add(new Rule("Poze pe care nu le mai foloseste niciun anunt", "pozele anunturilor", photos.size()));
        total += photos.size();
        Result result = new Result(now, by, rules, total);
        last = result;
        if (total > 0) {
            log.info("Database cleanup ({}): {} rows deleted", by == null ? "daily" : by, total);
        }
        return result;
    }

    public Result last() {
        return last;
    }
}
