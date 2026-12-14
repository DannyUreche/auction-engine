package com.DannyU.auction_engine.controller;

import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;

// Lightweight public health check: Render's own health checks (every few seconds, healthCheckPath in render.yaml),
// the keep-alive workflow (every 10 minutes, so the free Render instance doesn't spin down) and uptime monitors.
// It says whether the database works from what the app already saw (DatabaseHealth) and asks it only every few
// hours: a query on every call kept the free database awake around the clock (it is billed by its awake hours).
@io.swagger.v3.oas.annotations.tags.Tag(name = "Sistem", description = "Starea aplicatiei si a bazei de date.")
@RestController
@RequiredArgsConstructor
public class HealthController {

    private final com.DannyU.auction_engine.service.DatabaseHealth databaseHealth;
    private final com.DannyU.auction_engine.service.StatusService statusService;

    public record Health(String status, boolean database, Instant time) {
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Verificare de functionare (inclusiv baza de date)")
    @GetMapping("/api/health")
    public Health health() {
        boolean database = databaseHealth.check();
        return new Health(database ? "ok" : "degraded", database, Instant.now());
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Pagina de status: disponibilitate pe 24 h si 7 zile, timpi de raspuns, incidente")
    @GetMapping("/api/status")
    public com.DannyU.auction_engine.service.StatusService.Status status() {
        return statusService.status();
    }
}
