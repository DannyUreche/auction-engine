package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.ModerationDecision;
import com.DannyU.auction_engine.service.ModerationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

// Digital Services Act: the decisions about me and appeals against them, and the public transparency report
@Tag(name = "Moderare si transparenta", description = "Deciziile de moderare motivate, contestatiile si raportul public de transparenta (DSA).")
@RestController
@RequiredArgsConstructor
public class ModerationController {

    private final ModerationService moderationService;

    public record AppealRequest(String text) {
    }

    public record BlockedAppealRequest(String username, String password, String text) {
    }

    @Operation(summary = "Deciziile de moderare care ma privesc (cu motivarea lor)")
    @GetMapping("/api/users/me/moderation")
    public List<ModerationDecision> mine(Authentication authentication) {
        return moderationService.mine(authentication.getName());
    }

    @Operation(summary = "Contesta o decizie (o singura data, in 6 luni)")
    @PostMapping("/api/moderation/{id}/appeal")
    public ModerationDecision appeal(@PathVariable Integer id, @RequestBody AppealRequest request, Authentication authentication) {
        return moderationService.appeal(id, authentication.getName(), request.text());
    }

    @Operation(summary = "Contul blocat contesta blocarea (cu username si parola, fara token)")
    @PostMapping("/api/auth/appeal")
    public ModerationDecision appealBlocked(@RequestBody BlockedAppealRequest request) {
        return moderationService.appealBlocked(request.username(), request.password(), request.text());
    }

    @Operation(summary = "Raportul de transparenta: raportari, decizii, contestatii (doar cifre)")
    @GetMapping("/api/transparency")
    public ModerationService.TransparencyReport transparency() {
        return moderationService.transparency();
    }
}
