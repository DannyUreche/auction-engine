package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.dto.AuthResponse;
import com.DannyU.auction_engine.dto.LoginRequest;
import com.DannyU.auction_engine.dto.RegisterRequest;
import com.DannyU.auction_engine.service.AuthService;
import com.DannyU.auction_engine.service.PasswordResetService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@io.swagger.v3.oas.annotations.tags.Tag(name = "Autentificare", description = "Cont nou, login (cu pas 2FA optional), Google, resetare parola, confirmare email. Limitat la 10 cereri POST pe minut per IP.")
@RestController
@RequestMapping("/api/auth")
@RequiredArgsConstructor
public class AuthController {

    private final AuthService authService;
    private final PasswordResetService passwordResetService;
    private final com.DannyU.auction_engine.service.EmailVerificationService emailVerificationService;
    private final com.DannyU.auction_engine.service.GoogleTokenVerifier googleTokenVerifier;
    private final com.DannyU.auction_engine.service.EmailLoginService emailLoginService;

    // "Am uitat parola": trimite un link pe email (raspunsul e acelasi daca emailul exista sau nu)
    @io.swagger.v3.oas.annotations.Operation(summary = "Cere un link de resetare a parolei")
    @PostMapping("/forgot-password")
    public MessageResponse forgotPassword(@Valid @RequestBody ForgotPasswordRequest request) {
        passwordResetService.requestReset(request.email());
        return new MessageResponse("Daca exista un cont cu acest email, ti-am trimis un link de resetare a parolei.");
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Seteaza o parola noua cu tokenul din email")
    @PostMapping("/reset-password")
    public MessageResponse resetPassword(@Valid @RequestBody ResetPasswordRequest request) {
        passwordResetService.resetPassword(request.token(), request.password());
        return new MessageResponse("Parola a fost schimbata. Acum te poti autentifica.");
    }

    public record MessageResponse(String mesaj) {
    }

    public record ForgotPasswordRequest(
            @NotBlank(message = "Emailul este obligatoriu!")
            @Email(message = "Adresa de email nu este valida!")
            String email) {
    }

    public record ResetPasswordRequest(
            @NotBlank(message = "Link-ul de resetare este invalid sau a expirat!")
            String token,
            @NotBlank(message = "Parola este obligatorie!")
            @Size(min = 6, message = "Parola trebuie sa aiba minim 6 caractere!")
            @Size(max = 72, message = "Parola poate avea maxim 72 de caractere!")
            String password) {
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Creeaza un cont")
    @PostMapping("/register")
    public AuthService.RegisterResponse register(@Valid @RequestBody RegisterRequest request) {
        return authService.register(request);
    }

    // ---------- Email confirmation ----------

    @io.swagger.v3.oas.annotations.Operation(summary = "Confirma adresa de email cu codul primit si intra in cont")
    @PostMapping("/verify-email/code")
    public com.DannyU.auction_engine.dto.AuthResponse confirmEmailWithCode(@Valid @RequestBody EmailCodeVerifyRequest request) {
        return authService.verifyEmailCode(request.email(), request.code());
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Confirma adresa de email (link din emailurile mai vechi)")
    @PostMapping("/verify-email")
    public MessageResponse verifyEmail(@Valid @RequestBody TokenRequest request) {
        emailVerificationService.verify(request.token());
        return new MessageResponse("Adresa de email a fost confirmata. Acum te poti autentifica.");
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Retrimite codul de confirmare")
    @PostMapping("/resend-verification")
    public MessageResponse resendVerification(@Valid @RequestBody ForgotPasswordRequest request) {
        emailVerificationService.resend(request.email());
        return new MessageResponse("Daca adresa are un cont neconfirmat, ti-am trimis un cod nou.");
    }

    public record TokenRequest(@NotBlank(message = "Link-ul de confirmare este invalid sau a expirat!") String token) {
    }

    // ---------- Sign in with Google ----------

    public record GoogleConfig(String clientId) {
    }

    public record GoogleRequest(@NotBlank(message = "Autentificarea cu Google a esuat!") String credential) {
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Client ID-ul pentru \"Continua cu Google\"")
    @GetMapping("/google/config")
    public GoogleConfig googleConfig() {
        return new GoogleConfig(googleTokenVerifier.clientId());
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Intra cu un ID token Google")
    @PostMapping("/google")
    public AuthResponse google(@Valid @RequestBody GoogleRequest request) {
        return authService.loginWithGoogle(request.credential());
    }

    public record TwoFactorLoginRequest(@jakarta.validation.constraints.NotBlank(message = "Sesiune invalida!") String ticket,
                                        @jakarta.validation.constraints.NotBlank(message = "Introdu codul!") String code) {
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Al doilea pas al logarii (cod 2FA sau cod de rezerva)")
    @PostMapping("/login/2fa")
    public AuthResponse loginSecondStep(@Valid @RequestBody TwoFactorLoginRequest request) {
        return authService.loginSecondStep(request.ticket(), request.code());
    }

    // ---------- Login with a code sent by email ----------

    public record EmailCodeConfig(boolean enabled) {
    }

    public record EmailCodeRequest(
            @jakarta.validation.constraints.NotBlank(message = "Scrie adresa de email!")
            @jakarta.validation.constraints.Email(message = "Adresa de email nu este valida!")
            @io.swagger.v3.oas.annotations.media.Schema(example = "ana.pop@gmail.com") String email) {
    }

    public record EmailCodeVerifyRequest(
            @jakarta.validation.constraints.NotBlank(message = "Scrie adresa de email!")
            @jakarta.validation.constraints.Email(message = "Adresa de email nu este valida!")
            @io.swagger.v3.oas.annotations.media.Schema(example = "ana.pop@gmail.com") String email,
            @jakarta.validation.constraints.NotBlank(message = "Introdu codul!")
            @jakarta.validation.constraints.Pattern(regexp = "\\s*\\d{6}\\s*", message = "Codul are 6 cifre!")
            @io.swagger.v3.oas.annotations.media.Schema(example = "123456") String code) {
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Se poate intra cu un cod pe email? (doar cand trimiterea de emailuri e configurata)")
    @GetMapping("/email-code/config")
    public EmailCodeConfig emailCodeConfig() {
        return new EmailCodeConfig(emailLoginService.enabled());
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Trimite pe email un cod de intrare de 6 cifre (acelasi raspuns daca emailul nu are cont)")
    @PostMapping("/email-code")
    public MessageResponse requestEmailCode(@Valid @RequestBody EmailCodeRequest request) {
        emailLoginService.requestCode(request.email());
        return new MessageResponse("Daca exista un cont cu acest email, ti-am trimis un cod de 6 cifre (valabil 10 minute).");
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Intra in cont cu codul primit pe email (tokenul JWT sau pasul 2FA)")
    @PostMapping("/email-code/verify")
    public AuthResponse verifyEmailCode(@Valid @RequestBody EmailCodeVerifyRequest request) {
        return emailLoginService.verify(request.email(), request.code());
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Intra in cont (primesti tokenul JWT)")
    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request) {
        return ResponseEntity.ok(authService.login(request));
    }
}