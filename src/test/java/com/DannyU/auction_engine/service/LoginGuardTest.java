package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.repository.EmailVerificationTokenRepository;
import com.DannyU.auction_engine.repository.PasswordResetTokenRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.mockito.Answers;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

// The login form takes any text and wrong passwords for names without an account are counted too, while the
// per-address limit only slows a crowd of addresses down: what the guard keeps in memory must stay bounded
class LoginGuardTest {

    @Test
    void aFloodOfMadeUpNamesPushesOutOnlyTheIdlestEntries() {
        LoginGuard guard = new LoginGuard();
        long[] now = {1_000_000};
        guard.clock = () -> now[0];
        for (int i = 0; i < LoginGuard.MAX_KEYS - 1; i++) {
            now[0]++;
            guard.passwordFailed("inventat" + i);
        }
        // a real account being guessed right now
        for (int i = 0; i < LoginGuard.MAX_PASSWORD_FAILURES; i++) {
            guard.passwordFailed("ana_pop");
        }
        assertEquals(LoginGuard.MAX_KEYS, guard.size());

        // one name more: the tenth idle the longest gives way, the account in use keeps its counter
        now[0]++;
        guard.passwordFailed("inca_unul");
        assertEquals(LoginGuard.MAX_KEYS * 9 / 10 + 1, guard.size());
        assertThrows(LoginGuard.TooManyAttemptsException.class, () -> guard.checkPassword("ana_pop"));
    }

    @Test
    void aHugeNameIsCutBeforeItIsKept() {
        LoginGuard guard = new LoginGuard();
        String huge = "x".repeat(1_000_000);
        // different texts with the same first 254 characters are one entry of 254 characters
        for (int i = 0; i < LoginGuard.MAX_PASSWORD_FAILURES; i++) {
            guard.passwordFailed(huge + i);
        }
        assertEquals(1, guard.size());
        assertThrows(LoginGuard.TooManyAttemptsException.class, () -> guard.checkPassword(huge));
    }

    // The email forms answer the same for any address, but only an address with an account is counted
    @Test
    void madeUpAddressesTakeNoRoom() {
        UserRepository users = mock(UserRepository.class);
        when(users.findByEmailIgnoreCase(anyString())).thenReturn(Optional.empty());
        EmailService email = mock(EmailService.class);
        when(email.isConfigured()).thenReturn(true);
        LoginGuard guard = new LoginGuard();
        PasswordResetService reset = new PasswordResetService(users, guard, mock(PasswordResetTokenRepository.class),
                mock(PasswordEncoder.class), email);
        EmailVerificationService verification = new EmailVerificationService(mock(EmailVerificationTokenRepository.class),
                guard, users, email);
        EmailLoginService codes = new EmailLoginService(users, guard, email, mock(AuthService.class),
                mock(EntityManager.class, Answers.RETURNS_DEEP_STUBS));

        for (int i = 0; i < 50; i++) {
            reset.requestReset("nimeni" + i + "@test.ro");
            verification.resend("nimeni" + i + "@test.ro");
            codes.requestCode("nimeni" + i + "@test.ro");
        }
        assertEquals(0, guard.size());
    }

    @Test
    void anAddressGetsThreeEmailsAnHourWhateverTheLetterCase() {
        LoginGuard guard = new LoginGuard();
        long[] now = {1_000_000};
        guard.clock = () -> now[0];
        assertTrue(guard.allowEmail("Ana@Test.ro"));
        assertTrue(guard.allowEmail(" ana@test.ro"));
        assertTrue(guard.allowEmail("ana@test.ro"));
        assertFalse(guard.allowEmail("ANA@TEST.RO"));

        now[0] += LoginGuard.EMAIL_WINDOW_MS + 1;
        assertTrue(guard.allowEmail("ana@test.ro"));
    }
}
