package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.AuditEntry;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.ModerationDecision;
import com.DannyU.auction_engine.entity.ModerationDecision.Action;
import com.DannyU.auction_engine.entity.ModerationDecision.AppealStatus;
import com.DannyU.auction_engine.entity.Notification;
import com.DannyU.auction_engine.entity.Report;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.ModerationDecisionRepository;
import com.DannyU.auction_engine.repository.ReportRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

// Digital Services Act duties of the platform:
//   art. 16  whoever reported an item hears what was decided
//   art. 17  the affected user gets a statement of reasons (ground + explanation, whether AI helped detect it)
//   art. 20  they can appeal within 6 months, also from a blocked account (with their password); a human decides
//   art. 15/24  public transparency report (TransparencyReport) with the counts
@Service
@RequiredArgsConstructor
public class ModerationService {

    static final int APPEAL_MONTHS = 6;
    static final Map<Report.Reason, String> GROUNDS = Map.of(
            Report.Reason.FRAUD, "frauda sau inselaciune",
            Report.Reason.PROHIBITED, "obiect interzis",
            Report.Reason.WRONG_CATEGORY, "categorie sau descriere inselatoare",
            Report.Reason.OFFENSIVE, "continut ofensator",
            Report.Reason.OTHER, "incalcarea termenilor de utilizare");

    private final ModerationDecisionRepository decisionRepository;
    private final ReportRepository reportRepository;
    private final ItemRepository itemRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final AuditService auditService;
    private final AdminService adminService;
    private final PasswordEncoder passwordEncoder;
    private final org.springframework.transaction.PlatformTransactionManager transactionManager;
    private final LoginGuard loginGuard;
    private final EntityManager entityManager;

    public record Statement(Report.Reason ground, String explanation) {
    }

    public record TransparencyReport(LocalDateTime generatedAt, long reports, Map<String, Long> reportsByReason, long reportsFromAi,
                                     long reportsDismissed, long reportsOpen, Map<String, Long> decisionsByAction,
                                     Map<String, Long> decisionsByGround, long decisionsWithAiDetection, Double medianHoursToDecision,
                                     long appeals, long appealsUpheld, long appealsReversed, long appealsPending) {
    }

    // ---------- Decisions (called by AdminController before / after the action) ----------

    // Removes the item with its statement of reasons, in one transaction: the decision is recorded before the item
    // (and its reports) disappear, then the seller and the reporters are told
    @Transactional
    public ModerationDecision removeItem(Integer itemId, String admin, Statement statement) {
        validate(statement);
        Item item = itemRepository.findById(itemId).orElseThrow(() -> new IllegalArgumentException("Obiectul nu a fost gasit!"));
        List<Report> reports = entityManager.createQuery("SELECT r FROM Report r WHERE r.item.id = :id", Report.class)
                .setParameter("id", itemId).getResultList();
        ModerationDecision decision = decision(item.getSeller(), Action.ITEM_REMOVED, admin, statement);
        decision.setItemId(item.getId());
        decision.setItemName(item.getName());
        decision.setReportsHandled(reports.size());
        decision.setDetectedByAi(reports.stream().anyMatch(r -> r.getSource() == Report.Source.AI));
        decision.setFirstReportAt(reports.stream().map(Report::getCreatedAt).min(Comparator.naturalOrder()).orElse(null));
        decisionRepository.save(decision);
        User seller = item.getSeller();
        String itemName = item.getName();
        List<User> reporters = reports.stream().map(Report::getReporter).filter(java.util.Objects::nonNull).distinct().toList();
        adminService.deleteItem(itemId);

        notificationService.notify(seller, Notification.Type.MODERATION, null,
                "Anuntul \"" + itemName + "\" a fost eliminat. " + reasons(decision) + " Poti contesta decizia din Contul meu -> Setari cont.");
        reporters.forEach(reporter -> notificationService.notify(reporter, Notification.Type.MODERATION, null,
                "Am verificat raportarea ta despre \"" + itemName + "\": anuntul a fost eliminat. Multumim!"));
        return decision;
    }

    // A dismissed report: the reporter hears that the item was found within the rules
    @Transactional
    public void reportDismissed(Integer reportId) {
        reportRepository.findById(reportId).filter(report -> report.getReporter() != null).ifPresent(report ->
                notificationService.notify(report.getReporter(), Notification.Type.MODERATION, report.getItem(),
                        "Am verificat raportarea ta despre \"" + report.getItem().getName()
                                + "\": anuntul nu incalca regulile platformei, asa ca ramane publicat."));
    }

    // Blocks the account with its statement of reasons; it also arrives by email (the user can't log in any more)
    @Transactional
    public ModerationDecision blockAccount(Integer userId, String admin, Statement statement) {
        validate(statement);
        User user = userRepository.findById(userId).orElseThrow(() -> new IllegalArgumentException("Utilizatorul nu a fost gasit!"));
        adminService.setBlocked(userId, true);
        ModerationDecision decision = decisionRepository.save(decision(user, Action.ACCOUNT_BLOCKED, admin, statement));
        notificationService.notify(user, Notification.Type.MODERATION, null,
                "Contul tau a fost blocat. " + reasons(decision) + " Poti contesta decizia din pagina de autentificare.");
        return decision;
    }

    // ---------- Appeals ----------

    public List<ModerationDecision> mine(String username) {
        return decisionRepository.findByUser_UsernameOrderByCreatedAtDesc(username);
    }

    @Transactional
    public ModerationDecision appeal(Integer decisionId, String username, String text) {
        ModerationDecision decision = decisionRepository.findById(decisionId)
                .filter(d -> d.getUser().getUsername().equals(username))
                .orElseThrow(() -> new IllegalArgumentException("Decizia nu a fost gasita!"));
        return fileAppeal(decision, text);
    }

    // A blocked account can't log in: it proves who it is with the password and appeals its latest block
    @Transactional
    public ModerationDecision appealBlocked(String username, String password, String text) {
        // Checks the password, so it shares the login's brute-force limit (it would otherwise be a way to test passwords)
        loginGuard.checkPassword(username);
        User user = userRepository.findByUsername(username == null ? "" : username.trim())
                .filter(u -> password != null && passwordEncoder.matches(password, u.getPassword()))
                .orElse(null);
        if (user == null) {
            loginGuard.passwordFailed(username);
            throw new IllegalArgumentException("Username sau parola gresita!");
        }
        if (!user.isBlocked()) {
            throw new IllegalArgumentException("Contul tau nu este blocat.");
        }
        ModerationDecision decision = decisionRepository.findFirstByUser_IdAndActionOrderByCreatedAtDesc(user.getId(), Action.ACCOUNT_BLOCKED)
                .orElseThrow(() -> new IllegalArgumentException("Nu am gasit decizia de blocare. Scrie-ne pe pagina proiectului."));
        return fileAppeal(decision, text);
    }

    public List<ModerationDecision> pendingAppeals() {
        return decisionRepository.findByAppealStatusOrderByAppealAtAsc(AppealStatus.PENDING);
    }

    // A human decides: reversing a block unblocks the account; a removed item can't come back, the seller may post it again
    @Transactional
    public ModerationDecision resolveAppeal(Integer decisionId, String admin, boolean reverse, String reply) {
        ModerationDecision decision = decisionRepository.findById(decisionId)
                .filter(d -> d.getAppealStatus() == AppealStatus.PENDING)
                .orElseThrow(() -> new IllegalArgumentException("Contestatia nu a fost gasita sau a fost deja rezolvata."));
        String text = reply == null ? "" : reply.trim();
        if (text.length() < 5) {
            throw new IllegalArgumentException("Scrie raspunsul pentru utilizator.");
        }
        decision.setAppealStatus(reverse ? AppealStatus.REVERSED : AppealStatus.UPHELD);
        decision.setAppealReply(text);
        decision.setAppealResolvedAt(LocalDateTime.now());
        decisionRepository.save(decision);
        if (reverse && decision.getAction() == Action.ACCOUNT_BLOCKED) {
            adminService.setBlocked(decision.getUser().getId(), false);
        }
        String what = decision.getAction() == Action.ACCOUNT_BLOCKED ? "blocarea contului" : "eliminarea anuntului \"" + decision.getItemName() + "\"";
        notificationService.notify(decision.getUser(), Notification.Type.MODERATION, null,
                "Contestatia ta privind " + what + (reverse ? " a fost admisa. " : " a fost respinsa. ") + text);
        auditService.record(admin, AuditEntry.Action.RESOLVE_APPEAL, "USER", decision.getUser().getId(), decision.getUser().getUsername(),
                (reverse ? "admisa: " : "respinsa: ") + what);
        return decision;
    }

    // ---------- Transparency report (public, counts only) ----------

    // A public page with counts only: kept 10 minutes, and a hit takes no database connection (a checkout alone wakes
    // the free database); a miss reads only the columns it counts, never the reported listings
    private static final long TRANSPARENCY_MILLIS = 600_000;
    private volatile TransparencyReport transparencyCached;
    private volatile long transparencyAt;

    public TransparencyReport transparency() {
        TransparencyReport cached = transparencyCached;
        if (cached != null && System.currentTimeMillis() - transparencyAt < TRANSPARENCY_MILLIS) {
            return cached;
        }
        org.springframework.transaction.support.TransactionTemplate readOnly =
                new org.springframework.transaction.support.TransactionTemplate(transactionManager);
        readOnly.setReadOnly(true);
        TransparencyReport fresh = readOnly.execute(status -> buildTransparency());
        transparencyCached = fresh;
        transparencyAt = System.currentTimeMillis();
        return fresh;
    }

    private TransparencyReport buildTransparency() {
        List<ReportRepository.Facts> reports = reportRepository.findAllProjectedBy();
        List<ModerationDecision> decisions = decisionRepository.findAllByOrderByCreatedAtDesc();
        Map<String, Long> byReason = new LinkedHashMap<>();
        for (Report.Reason reason : Report.Reason.values()) {
            byReason.put(reason.name(), reports.stream().filter(r -> r.getReason() == reason).count()
                    + decisions.stream().filter(d -> d.getAction() == Action.ITEM_REMOVED && d.getGround() == reason)
                    .mapToLong(ModerationDecision::getReportsHandled).sum());
        }
        Map<String, Long> byAction = new LinkedHashMap<>();
        for (Action action : Action.values()) {
            byAction.put(action.name(), decisions.stream().filter(d -> d.getAction() == action).count());
        }
        Map<Report.Reason, Long> grounds = new EnumMap<>(Report.Reason.class);
        decisions.forEach(d -> grounds.merge(d.getGround(), 1L, Long::sum));
        Map<String, Long> byGround = new LinkedHashMap<>();
        grounds.forEach((ground, count) -> byGround.put(ground.name(), count));

        // Hours from the first report to the decision (removed items) or to the dismissal
        List<Double> hours = new ArrayList<>();
        decisions.stream().filter(d -> d.getFirstReportAt() != null)
                .forEach(d -> hours.add(Duration.between(d.getFirstReportAt(), d.getCreatedAt()).toMinutes() / 60.0));
        reports.stream().filter(r -> r.getResolvedAt() != null)
                .forEach(r -> hours.add(Duration.between(r.getCreatedAt(), r.getResolvedAt()).toMinutes() / 60.0));
        hours.sort(Comparator.naturalOrder());
        Double median = hours.isEmpty() ? null : Math.round(hours.get(hours.size() / 2) * 10) / 10.0;

        long removedReports = decisions.stream().mapToLong(ModerationDecision::getReportsHandled).sum();
        return new TransparencyReport(LocalDateTime.now(), reports.size() + removedReports, byReason,
                reports.stream().filter(r -> r.getSource() == Report.Source.AI).count(),
                reports.stream().filter(r -> r.getStatus() == Report.Status.DISMISSED).count(),
                reports.stream().filter(r -> r.getStatus() == Report.Status.OPEN).count(),
                byAction, byGround, decisions.stream().filter(ModerationDecision::isDetectedByAi).count(), median,
                decisions.stream().filter(d -> d.getAppealStatus() != null).count(),
                decisions.stream().filter(d -> d.getAppealStatus() == AppealStatus.UPHELD).count(),
                decisions.stream().filter(d -> d.getAppealStatus() == AppealStatus.REVERSED).count(),
                decisions.stream().filter(d -> d.getAppealStatus() == AppealStatus.PENDING).count());
    }

    // ---------- Helpers ----------

    private ModerationDecision fileAppeal(ModerationDecision decision, String text) {
        String clean = text == null ? "" : text.trim();
        if (clean.length() < 20 || clean.length() > 2000) {
            throw new IllegalArgumentException("Explica de ce nu esti de acord (20-2000 de caractere).");
        }
        if (decision.getAppealStatus() != null) {
            throw new IllegalArgumentException("Ai contestat deja aceasta decizie.");
        }
        if (decision.getCreatedAt().isBefore(LocalDateTime.now().minusMonths(APPEAL_MONTHS))) {
            throw new IllegalArgumentException("Termenul de contestare (" + APPEAL_MONTHS + " luni) a trecut.");
        }
        decision.setAppealText(clean);
        decision.setAppealAt(LocalDateTime.now());
        decision.setAppealStatus(AppealStatus.PENDING);
        return decisionRepository.save(decision);
    }

    private static void validate(Statement statement) {
        String explanation = statement == null || statement.explanation() == null ? "" : statement.explanation().trim();
        if (explanation.length() < 10) {
            throw new IllegalArgumentException("Scrie motivul deciziei (cel putin 10 caractere): il primeste utilizatorul.");
        }
    }

    private static ModerationDecision decision(User user, Action action, String admin, Statement statement) {
        Report.Reason ground = statement.ground() == null ? Report.Reason.OTHER : statement.ground();
        String explanation = statement.explanation().trim();
        ModerationDecision decision = new ModerationDecision();
        decision.setUser(user);
        decision.setAction(action);
        decision.setGround(ground);
        decision.setExplanation(explanation.length() > 2000 ? explanation.substring(0, 2000) : explanation);
        decision.setAdmin(admin);
        return decision;
    }

    private static String reasons(ModerationDecision decision) {
        return "Motiv: " + GROUNDS.get(decision.getGround()) + " - " + decision.getExplanation()
                + (decision.isDetectedByAi() ? " (semnalat initial de moderarea automata, decis de un administrator)." : ".");
    }
}
