package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.dto.AuthResponse;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.UserRepository;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;

// "Intra cu un cod pe email": a 6-digit code sent to the account's address replaces the password.
//   - the answer to a request is the same whether the address has an account or not (no account enumeration);
//   - at most 3 emails per address per hour (LoginGuard.allowEmail), 5 wrong codes per account per 15 minutes
//     (LoginGuard.checkCode, shared with the two-factor codes) and the per-IP limit of AuthRateLimitFilter;
//   - a code is valid 10 minutes and works once; only the SHA-256 of "<user id>:<code>" is stored (V50);
//   - receiving the code proves the address, so it also confirms an unverified email;
//   - an account with two-factor authentication still has to give the code from the app (AuthService.afterFirstFactor).
// Available only when outgoing email is configured (MAIL_HOST); otherwise the login page hides the option.
@Service
@RequiredArgsConstructor
public class EmailLoginService {

    static final Duration VALIDITY = Duration.ofMinutes(10);
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String WRONG_CODE = "Codul nu este corect sau a expirat!";

    private final UserRepository userRepository;
    private final LoginGuard loginGuard;
    private final EmailService emailService;
    private final AuthService authService;
    private final EntityManager entityManager;

    public boolean enabled() {
        return emailService.isConfigured();
    }

    @Transactional
    public void requestCode(String email) {
        if (!enabled()) {
            throw new IllegalArgumentException("Intrarea cu cod pe email nu este disponibila acum. Intra cu parola.");
        }
        String address = email.trim();
        LocalDateTime now = LocalDateTime.now();
        entityManager.createNativeQuery("DELETE FROM email_login_codes WHERE expires_at < :now").setParameter("now", now).executeUpdate();
        // at most 3 emails per address per hour, with the same answer: nobody can flood an inbox
        userRepository.findByEmailIgnoreCase(address).filter(user -> !user.isBlocked())
                .filter(user -> loginGuard.allowEmail(user.getEmail())).ifPresent(user -> {
            String code = String.format("%06d", RANDOM.nextInt(1_000_000));
            // a new code replaces the previous one
            entityManager.createNativeQuery("DELETE FROM email_login_codes WHERE user_id = :user").setParameter("user", user.getId()).executeUpdate();
            entityManager.createNativeQuery("INSERT INTO email_login_codes (user_id, code_hash, expires_at) VALUES (:user, :hash, :expires)")
                    .setParameter("user", user.getId()).setParameter("hash", hash(user, code))
                    .setParameter("expires", now.plus(VALIDITY)).executeUpdate();
            emailService.sendAfterCommit(user.getEmail(), "Codul tau de intrare - Licitatii.live", EmailLetter.to(user.getUsername())
                    .kicker("COD DE INTRARE")
                    .title("Codul tau pentru a intra in cont")
                    .code(code)
                    .paragraph("Il poti folosi o singura data, in urmatoarele 10 minute.")
                    .note("Daca nu ai cerut tu codul, ignora acest email: fara el nimeni nu poate intra in cont."));
        });
    }

    @Transactional
    public AuthResponse verify(String email, String code) {
        User user = userRepository.findByEmailIgnoreCase(email.trim())
                .orElseThrow(() -> new IllegalArgumentException(WRONG_CODE));
        loginGuard.checkCode(user.getUsername());
        @SuppressWarnings("unchecked")
        List<String> valid = entityManager.createNativeQuery("SELECT code_hash FROM email_login_codes WHERE user_id = :user AND expires_at > :now")
                .setParameter("user", user.getId()).setParameter("now", LocalDateTime.now()).getResultList();
        byte[] given = hash(user, code.trim()).getBytes(StandardCharsets.UTF_8);
        boolean matches = valid.stream().anyMatch(stored -> MessageDigest.isEqual(stored.getBytes(StandardCharsets.UTF_8), given));
        if (!matches) {
            loginGuard.codeFailed(user.getUsername());
            throw new IllegalArgumentException(WRONG_CODE);
        }
        loginGuard.codeSucceeded(user.getUsername());
        entityManager.createNativeQuery("DELETE FROM email_login_codes WHERE user_id = :user").setParameter("user", user.getId()).executeUpdate();
        // the code reached this inbox, so the address is confirmed
        authService.confirmEmailOwner(user);
        userRepository.save(user);
        return authService.afterFirstFactor(user);
    }

    private static String hash(User user, String code) {
        return PasswordResetService.hash(user.getId() + ":" + code);
    }
}
