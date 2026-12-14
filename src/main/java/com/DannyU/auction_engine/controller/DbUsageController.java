package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.AuditEntry;
import com.DannyU.auction_engine.service.AuditService;
import com.DannyU.auction_engine.service.DbCleanupService;
import com.DannyU.auction_engine.service.DbUsageService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

// How much of the free database's monthly allowances the site uses (admin tab "Baza de date" and the warning bar)
@io.swagger.v3.oas.annotations.tags.Tag(name = "Administrare", description = "Doar pentru administratori (rol ADMIN).")
@RestController
@RequestMapping("/api/admin/db")
@RequiredArgsConstructor
public class DbUsageController {

    private final DbUsageService dbUsageService;
    private final DbCleanupService dbCleanupService;
    private final AuditService auditService;

    public record Overview(DbUsageService.Report report, DbCleanupService.Result lastCleanup) {
    }

    // storagePercent: null until the database's size was measured once
    public record Level(DbUsageService.Level level, double transferPercent, double computePercent, Double storagePercent,
                        List<String> warnings) {
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Consumul bazei de date luna asta: transfer, ore de calcul, spatiu, cine consuma")
    @GetMapping
    public Overview report() {
        return new Overview(dbUsageService.report(), dbCleanupService.last());
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Sterge acum ce nu mai foloseste nimeni (coduri expirate, notificari vechi citite, poze fara anunt...)")
    @PostMapping("/cleanup")
    public DbCleanupService.Result cleanup(Authentication authentication) {
        DbCleanupService.Result result = dbCleanupService.run(authentication.getName());
        auditService.record(authentication.getName(), AuditEntry.Action.DB_CLEANUP, null, null, null, result.deleted() + " randuri sterse");
        return result;
    }

    // Read from memory (no database query), for the warning bar admins see on every page
    @io.swagger.v3.oas.annotations.Operation(summary = "Nivelul de avertizare al bazei de date (pentru bara de avertizare)")
    @GetMapping("/level")
    public Level level() {
        DbUsageService.Usage usage = dbUsageService.usage();
        return new Level(usage.level(), usage.transfer().percent(), usage.compute().percent(),
                usage.storage() == null ? null : usage.storage().percent(), usage.warnings());
    }
}
