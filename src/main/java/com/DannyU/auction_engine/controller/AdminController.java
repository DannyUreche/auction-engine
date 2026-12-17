package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.dto.AdminDtos;
import com.DannyU.auction_engine.entity.AuditEntry;
import com.DannyU.auction_engine.service.AdminService;
import com.DannyU.auction_engine.service.DemoDataService;
import com.DannyU.auction_engine.service.EmailService;
import com.DannyU.auction_engine.repository.UserRepository;
import org.springframework.security.core.Authentication;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

// Rutele de administrare. Accesul (doar rolul ADMIN) este verificat in SecurityConfig.
@io.swagger.v3.oas.annotations.tags.Tag(name = "Administrare", description = "Doar pentru administratori (rol ADMIN).")
@RestController
@RequestMapping("/api/admin")
@RequiredArgsConstructor
public class AdminController {

    private final AdminService adminService;
    private final com.DannyU.auction_engine.service.ModerationService moderationService;
    private final com.DannyU.auction_engine.service.ShillDetectionService shillDetectionService;
    private final DemoDataService demoDataService;
    private final com.DannyU.auction_engine.service.RecentBidsService recentBidsService;
    private final com.DannyU.auction_engine.service.AuditService auditService;
    private final EmailService emailService;
    private final UserRepository userRepository;
    private final com.DannyU.auction_engine.service.ClaudeClient claudeClient;
    private final com.DannyU.auction_engine.repository.ItemRepository itemRepository;
    private final com.DannyU.auction_engine.service.FeaturedService featuredService;

    public record EmailStatus(boolean configured, String from) {
    }

    public record Message(String mesaj) {
    }

    public record AiStatus(boolean enabled, long pendingListings) {
    }

    // AI features on? (ANTHROPIC_API_KEY) and how many listings still wait for the AI moderation
    @io.swagger.v3.oas.annotations.Operation(summary = "Starea moderarii AI")
    @GetMapping("/ai")
    public AiStatus aiStatus() {
        return new AiStatus(claudeClient.isEnabled(), itemRepository.countByAiCheckedFalseAndActiveTrue());
    }

    // Is SMTP configured? (the admin panel shows it next to the "send test email" button)
    @io.swagger.v3.oas.annotations.Operation(summary = "Starea trimiterii de emailuri")
    @GetMapping("/email")
    public EmailStatus emailStatus() {
        return new EmailStatus(emailService.isConfigured(), emailService.isConfigured() ? emailService.from() : null);
    }

    // Sends a test email to the logged-in admin, to check the SMTP settings (e.g. Brevo)
    @io.swagger.v3.oas.annotations.Operation(summary = "Trimite un email de test")
    @PostMapping("/email/test")
    public Message sendTestEmail(Authentication authentication) {
        String to = userRepository.findByUsername(authentication.getName()).orElseThrow().getEmail();
        emailService.sendOrThrow(to, "Test Licitatii.live", com.DannyU.auction_engine.service.EmailLetter.to(authentication.getName())
                .kicker("EMAIL DE TEST")
                .stamp("FUNCTIONEAZA")
                .title("Emailurile pleaca")
                .paragraph("Acesta este un email de test trimis din pagina de administrare. Daca il primesti, notificarile pe email functioneaza.")
                .row("Expeditor", emailService.from())
                .row("Catre", to)
                .button("Deschide site-ul", emailService.link("/"))
                .reason("Primesti acest email pentru ca esti administrator pe Licitatii.live."));
        auditService.record(authentication.getName(), AuditEntry.Action.TEST_EMAIL, null, null, null, null);
        return new Message("Emailul de test a fost trimis la " + to + ". Verifica si folderul Spam.");
    }

    // remaining = demo listings still to delete (the delete runs in batches)
    public record DemoStatus(boolean exists, int items, int remaining) {
    }

    // Date demo pentru prezentari (utilizatori demo_..., obiecte cu poze si oferte)
    @io.swagger.v3.oas.annotations.Operation(summary = "Cate date demo exista")
    @GetMapping("/demo-data")
    public DemoStatus demoStatus() {
        return new DemoStatus(demoDataService.anyExists(), 0, 0);
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Genereaza datele demo")
    @PostMapping("/demo-data")
    public DemoStatus generateDemoData(Authentication authentication) {
        int items = demoDataService.generate(authentication.getName());
        recentBidsService.forget();
        com.DannyU.auction_engine.service.SearchCache.listingsChanged();
        auditService.record(authentication.getName(), AuditEntry.Action.DEMO_GENERATE, null, null, null, items + " obiecte");
        return new DemoStatus(true, items, 0);
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Adauga un lot de produse demo in catalogul mare (max 100 pe cerere, repeta pentru mai multe)")
    @PostMapping("/demo-data/bulk")
    public DemoStatus generateBulk(@RequestParam(defaultValue = "100") int count, Authentication authentication) {
        // Small batches: one request with 1000 listings ran the free 512 MB instance out of memory
        if (count < 1 || count > DemoDataService.BULK_BATCH) {
            throw new IllegalArgumentException("Alege intre 1 si " + DemoDataService.BULK_BATCH + " de produse pe cerere.");
        }
        int items = demoDataService.generateBulk(count, true);
        recentBidsService.forget();
        com.DannyU.auction_engine.service.SearchCache.listingsChanged();
        auditService.record(authentication.getName(), AuditEntry.Action.DEMO_GENERATE, null, null, null, items + " produse (catalog mare)");
        return new DemoStatus(true, items, 0);
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Adauga un lot din catalogul pe o luna: produse in subcategoriile, zilele de final (urmatoarele 30) si judetele cu cele mai putine licitatii (max 100 pe cerere)")
    @PostMapping("/demo-data/month")
    public DemoStatus generateMonth(@RequestParam(defaultValue = "50") int count, Authentication authentication) {
        int items = demoDataService.generateMonth(count);
        recentBidsService.forget();
        com.DannyU.auction_engine.service.SearchCache.listingsChanged();
        auditService.record(authentication.getName(), AuditEntry.Action.DEMO_GENERATE, null, null, null, items + " produse (catalog pe o luna)");
        return new DemoStatus(true, items, 0);
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Sterge datele demo, cate un lot (repeta cat timp remaining > 0)")
    @DeleteMapping("/demo-data")
    public DemoStatus deleteDemoData(@RequestParam(defaultValue = "300") int batch, Authentication authentication) {
        DemoDataService.DeleteStep step = demoDataService.deleteBatch(Math.max(1, Math.min(batch, 1000)));
        recentBidsService.forget();
        com.DannyU.auction_engine.service.SearchCache.listingsChanged();
        if (step.remaining() == 0) {
            auditService.record(authentication.getName(), AuditEntry.Action.DEMO_DELETE, null, null, null, "datele demo sterse");
        }
        return new DemoStatus(step.remaining() > 0, step.deleted(), step.remaining());
    }

    // Choose / reset "Licitatia saptamanii" (without a choice the busiest auction is shown)
    @io.swagger.v3.oas.annotations.Operation(summary = "Alege licitatia saptamanii")
    @PostMapping("/items/{id}/feature")
    public ResponseEntity<Void> feature(@PathVariable Integer id, Authentication authentication) {
        featuredService.choose(id);
        auditService.record(authentication.getName(), AuditEntry.Action.FEATURE_ITEM, "ITEM", id, auditService.itemLabel(id), null);
        return ResponseEntity.noContent().build();
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Renunta la licitatia saptamanii aleasa manual")
    @DeleteMapping("/featured")
    public ResponseEntity<Void> clearFeatured(Authentication authentication) {
        featuredService.clear();
        auditService.record(authentication.getName(), AuditEntry.Action.CLEAR_FEATURED, null, null, null, null);
        return ResponseEntity.noContent().build();
    }

    // The latest 200 admin actions
    @io.swagger.v3.oas.annotations.Operation(summary = "Jurnalul actiunilor de administrare (ultimele 200)")
    @GetMapping("/audit")
    public List<AuditEntry> audit() {
        return auditService.recent();
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Statistici generale")
    @GetMapping("/stats")
    public AdminDtos.Stats stats() {
        return adminService.stats();
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Date pentru grafice (oferte pe zi, vanzari pe categorii, top vanzatori)")
    @GetMapping("/charts")
    public AdminDtos.Charts charts() {
        return adminService.charts();
    }

    public record ShillReviewRequest(Integer bidderId, Integer sellerId) {
    }

    public record AppealDecision(boolean reverse, String reply) {
    }

    // Appeals against moderation decisions (DSA art. 20), oldest first
    @io.swagger.v3.oas.annotations.Operation(summary = "Contestatiile in asteptare")
    @GetMapping("/appeals")
    public java.util.List<com.DannyU.auction_engine.entity.ModerationDecision> appeals() {
        return moderationService.pendingAppeals();
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Rezolva o contestatie: admisa (reverse=true; deblocheaza contul) sau respinsa")
    @PostMapping("/appeals/{id}")
    public com.DannyU.auction_engine.entity.ModerationDecision resolveAppeal(@PathVariable Integer id, @RequestBody AppealDecision request,
                                                                             Authentication authentication) {
        return moderationService.resolveAppeal(id, authentication.getName(), request.reverse(), request.reply());
    }

    // Possible shill bidding: pairs bidder -> seller with a risk score and the reasons (ShillDetectionService)
    @io.swagger.v3.oas.annotations.Operation(summary = "Licitare suspecta (shill bidding): perechi licitator - vanzator cu scor de risc")
    @GetMapping("/shill")
    public java.util.List<com.DannyU.auction_engine.service.ShillDetectionService.Suspect> shill() {
        return shillDetectionService.suspects();
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Marcheaza o pereche licitator - vanzator ca verificata (nu mai apare)")
    @PostMapping("/shill/dismiss")
    public org.springframework.http.ResponseEntity<Void> dismissShill(@RequestBody ShillReviewRequest request, Authentication authentication) {
        shillDetectionService.dismiss(request.bidderId(), request.sellerId(), authentication.getName());
        return org.springframework.http.ResponseEntity.noContent().build();
    }

    // Reports of suspicious items (deleting the item removes its reports too)
    @io.swagger.v3.oas.annotations.Operation(summary = "Raportarile deschise")
    @GetMapping("/reports")
    public List<AdminDtos.ReportRow> reports() {
        return adminService.openReports();
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Inchide o raportare")
    @PostMapping("/reports/{id}/dismiss")
    public ResponseEntity<Void> dismissReport(@PathVariable Integer id, Authentication authentication) {
        String label = auditService.reportLabel(id);
        adminService.dismissReport(id);
        moderationService.reportDismissed(id);
        auditService.record(authentication.getName(), AuditEntry.Action.DISMISS_REPORT, "REPORT", id, label, null);
        return ResponseEntity.noContent().build();
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Blocheaza un utilizator, cu motivarea trimisa lui (temei + explicatie)")
    @PostMapping("/users/{id}/block")
    public ResponseEntity<Void> block(@PathVariable Integer id, @RequestBody(required = false) com.DannyU.auction_engine.service.ModerationService.Statement statement,
                                      Authentication authentication) {
        var decision = moderationService.blockAccount(id, authentication.getName(), statement);
        auditService.record(authentication.getName(), AuditEntry.Action.BLOCK_USER, "USER", id, auditService.userLabel(id), decision.getExplanation());
        return ResponseEntity.noContent().build();
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Deblocheaza un utilizator")
    @PostMapping("/users/{id}/unblock")
    public ResponseEntity<Void> unblock(@PathVariable Integer id, Authentication authentication) {
        adminService.setBlocked(id, false);
        auditService.record(authentication.getName(), AuditEntry.Action.UNBLOCK_USER, "USER", id, auditService.userLabel(id), null);
        return ResponseEntity.noContent().build();
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Utilizatorii, cei mai noi primii (q = nume, email sau id; limit implicit 100, maxim 1000)")
    @GetMapping("/users")
    public List<AdminDtos.UserRow> users(@RequestParam(required = false) String q,
                                         @RequestParam(defaultValue = "" + AdminService.ADMIN_PAGE) int limit) {
        return adminService.users(q, limit);
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Obiectele, cele mai noi primele (q = nume, vanzator, castigator sau id; limit implicit 100, maxim 1000)")
    @GetMapping("/items")
    public List<AdminDtos.ItemRow> items(@RequestParam(required = false) String q,
                                         @RequestParam(defaultValue = "" + AdminService.ADMIN_PAGE) int limit) {
        return adminService.items(q, limit);
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Inchide acum o licitatie")
    @PostMapping("/items/{id}/close")
    public AdminDtos.ItemRow closeNow(@PathVariable Integer id, Authentication authentication) {
        AdminDtos.ItemRow row = adminService.closeNow(id);
        auditService.record(authentication.getName(), AuditEntry.Action.CLOSE_AUCTION, "ITEM", id, row.name(),
                row.winner() == null ? "fara castigator" : "castigator " + row.winner());
        return row;
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Sterge un obiect (cu ofertele si pozele lui), cu motivarea trimisa vanzatorului")
    @DeleteMapping("/items/{id}")
    public ResponseEntity<Void> deleteItem(@PathVariable Integer id, @RequestBody(required = false) com.DannyU.auction_engine.service.ModerationService.Statement statement,
                                           Authentication authentication) {
        String label = auditService.itemLabel(id);
        var decision = moderationService.removeItem(id, authentication.getName(), statement);
        auditService.record(authentication.getName(), AuditEntry.Action.DELETE_ITEM, "ITEM", id, label, decision.getExplanation());
        return ResponseEntity.noContent().build();
    }
}
