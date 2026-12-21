package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.EmailVerificationToken;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.EmailVerificationTokenRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;

// Email confirmation for new accounts (owner 2026-12-21: no account without a confirmed address): a 6-digit code sent
// to the address, valid 30 minutes, single use; only the SHA-256 of "<user id>:<code>" is stored. A new code replaces
// the previous one; wrong codes count in LoginGuard.checkCode (5 per account per 15 minutes, shared with 2FA), emails
// in LoginGuard.allowEmail (3 per address per hour). Links sent before the codes (48 h) still work through verify(token).
@Service
@RequiredArgsConstructor
public class EmailVerificationService {

    static final Duration VALIDITY = Duration.ofMinutes(30);
    private static final SecureRandom RANDOM = new SecureRandom();
    static final String WRONG_CODE = "Codul nu este corect sau a expirat!";

    private final EmailVerificationTokenRepository tokenRepository;
    private final LoginGuard loginGuard;
    private final UserRepository userRepository;
    private final EmailService emailService;

    @Transactional
    public void sendCode(User user) {
        String code = String.format("%06d", RANDOM.nextInt(1_000_000));
        tokenRepository.deleteByUser(user);
        tokenRepository.flush();
        EmailVerificationToken verification = new EmailVerificationToken();
        verification.setUser(user);
        verification.setTokenHash(hash(user, code));
        verification.setExpiresAt(LocalDateTime.now().plus(VALIDITY));
        tokenRepository.save(verification);

        emailService.sendAfterCommit(user.getEmail(), "Codul de confirmare - Licitatii.live", EmailLetter.to(user.getUsername())
                .kicker("CONFIRMARE CONT")
                .stamp("BUN VENIT")
                .title("Confirma adresa de email")
                .paragraph("Scrie acest cod pe site ca sa-ti activezi contul:")
                .code(code)
                .note("Codul e valabil 30 de minute si merge o singura data.")
                .note("Daca nu ai creat tu un cont pe Licitatii.live, ignora acest email."));
    }

    // Sends a new code when the address may receive one now (at most 3 emails an hour)
    @Transactional
    public void sendCodeIfAllowed(User user) {
        if (!user.isEmailVerified() && loginGuard.allowEmail(user.getEmail())) {
            sendCode(user);
        }
    }

    // The code typed on the site: confirms the address and returns the account (the caller logs it in)
    @Transactional
    public User verifyCode(String email, String code) {
        User user = userRepository.findByEmailIgnoreCase(email.trim())
                .filter(u -> !u.isEmailVerified())
                .orElseThrow(() -> new IllegalArgumentException(WRONG_CODE));
        loginGuard.checkCode(user.getUsername());
        byte[] given = hash(user, code.trim()).getBytes(StandardCharsets.UTF_8);
        boolean matches = tokenRepository.findByUserAndUsedFalseAndExpiresAtAfter(user, LocalDateTime.now()).stream()
                .anyMatch(stored -> MessageDigest.isEqual(stored.getTokenHash().getBytes(StandardCharsets.UTF_8), given));
        if (!matches) {
            loginGuard.codeFailed(user.getUsername());
            throw new IllegalArgumentException(WRONG_CODE);
        }
        loginGuard.codeSucceeded(user.getUsername());
        tokenRepository.deleteByUser(user);
        user.setEmailVerified(true);
        return userRepository.save(user);
    }

    // A link from an email sent before the codes
    @Transactional
    public void verify(String token) {
        EmailVerificationToken verification = tokenRepository.findByTokenHash(PasswordResetService.hash(token))
                .filter(v -> !v.isUsed() && v.getExpiresAt().isAfter(LocalDateTime.now()))
                .orElseThrow(() -> new IllegalArgumentException("Link-ul de confirmare este invalid sau a expirat!"));
        verification.setUsed(true);
        verification.getUser().setEmailVerified(true);
    }

    // Same answer whether the address exists or not
    @Transactional
    public void resend(String email) {
        userRepository.findByEmailIgnoreCase(email.trim()).ifPresent(this::sendCodeIfAllowed);
    }

    private static String hash(User user, String code) {
        return PasswordResetService.hash(user.getId() + ":" + code);
    }
}
