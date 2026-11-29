package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.AuditEntry;
import com.DannyU.auction_engine.service.AuditService;
import com.DannyU.auction_engine.service.PilotService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.Map;

// Pilot with real users: anyone can send feedback from any page; admins follow the pilot's numbers
@Tag(name = "Pilot si feedback", description = "Feedback de la testeri (din orice pagina) si cifrele pilotului pentru administratori.")
@RestController
@RequiredArgsConstructor
public class PilotController {

    private final PilotService pilotService;
    private final AuditService auditService;

    public record FeedbackRequest(
            @Schema(example = "BUG", description = "BUG, IDEA, PRAISE sau OTHER") String kind,
            @Schema(example = "4", description = "Nota 1-5, optionala") Integer rating,
            @Schema(example = "Butonul de licitare nu se vede bine pe telefon.") String message,
            @Schema(example = "/items/12") String path) {
    }

    public record PilotStart(@Schema(example = "2026-12-01") LocalDate start) {
    }

    @Operation(summary = "Trimite feedback (cu sau fara cont)")
    @PostMapping("/api/feedback")
    public ResponseEntity<Void> feedback(@RequestBody FeedbackRequest body, Authentication authentication, HttpServletRequest request) {
        String username = authentication == null || authentication instanceof AnonymousAuthenticationToken ? null : authentication.getName();
        String forwarded = request.getHeader("X-Forwarded-For");
        String ip = forwarded != null && !forwarded.isBlank() ? forwarded.split(",")[0].trim() : request.getRemoteAddr();
        pilotService.submit(username, ip, body.kind(), body.rating(), body.message(), body.path(), request.getHeader("User-Agent"));
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Cifrele pilotului de la data de inceput")
    @GetMapping("/api/admin/pilot")
    public PilotService.Pilot pilot() {
        return pilotService.pilot();
    }

    @Operation(summary = "Stabileste data de inceput a pilotului")
    @PostMapping("/api/admin/pilot/start")
    public Map<String, LocalDate> start(@RequestBody PilotStart body, Authentication authentication) {
        LocalDate start = pilotService.setStart(body.start());
        auditService.record(authentication.getName(), AuditEntry.Action.SET_PILOT_START, null, null, start.toString(), null);
        return Map.of("start", start);
    }

    @Operation(summary = "Marcheaza un feedback ca rezolvat (sau il redeschide)")
    @PostMapping("/api/admin/feedback/{id}/done")
    public ResponseEntity<Void> done(@PathVariable Integer id, @RequestParam(defaultValue = "true") boolean done, Authentication authentication) {
        pilotService.setDone(id, done);
        if (done) {
            auditService.record(authentication.getName(), AuditEntry.Action.RESOLVE_FEEDBACK, "FEEDBACK", id, null, null);
        }
        return ResponseEntity.noContent().build();
    }
}
