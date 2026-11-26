package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.dto.AuthResponse;
import com.DannyU.auction_engine.service.PasskeyService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;

// Passkeys (WebAuthn): manage them in the account, log in with them without a password (see PasskeyService)
@Tag(name = "Passkeys", description = "Intrare cu amprenta, fata sau PIN-ul dispozitivului (WebAuthn), fara parola.")
@RestController
@RequiredArgsConstructor
public class PasskeyController {

    private final PasskeyService passkeyService;

    public record RegisterRequest(String challengeId, String name, PasskeyService.Credential credential) {
    }

    public record LoginRequest(String challengeId, PasskeyService.Credential credential) {
    }

    @Operation(summary = "Passkey-urile mele")
    @GetMapping("/api/users/me/passkeys")
    public List<PasskeyService.PasskeyView> list(Authentication authentication) {
        return passkeyService.list(authentication.getName());
    }

    @Operation(summary = "Optiunile pentru navigator.credentials.create (pasul 1 al adaugarii)")
    @PostMapping("/api/users/me/passkeys/options")
    public PasskeyService.Options registrationOptions(Authentication authentication) {
        return passkeyService.registrationOptions(authentication.getName());
    }

    @Operation(summary = "Salveaza passkey-ul creat de dispozitiv (pasul 2)")
    @PostMapping("/api/users/me/passkeys")
    public PasskeyService.PasskeyView register(@RequestBody RegisterRequest request, Authentication authentication) {
        return passkeyService.register(authentication.getName(), request.challengeId(), request.name(), request.credential());
    }

    @Operation(summary = "Sterge un passkey")
    @DeleteMapping("/api/users/me/passkeys/{id}")
    public ResponseEntity<Void> delete(@PathVariable Integer id, Authentication authentication) {
        passkeyService.delete(authentication.getName(), id);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Optiunile pentru navigator.credentials.get (intrare cu passkey, pasul 1)")
    @PostMapping("/api/auth/passkey/options")
    public PasskeyService.Options loginOptions() {
        return passkeyService.loginOptions();
    }

    @Operation(summary = "Intra cu passkey-ul semnat de dispozitiv (pasul 2) -> token JWT")
    @PostMapping("/api/auth/passkey")
    public AuthResponse login(@RequestBody LoginRequest request) {
        return passkeyService.login(request.challengeId(), request.credential());
    }
}
