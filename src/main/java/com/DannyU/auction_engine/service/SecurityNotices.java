package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.User;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

// Emails the account owner when a way to sign in changes: a new passkey (it signs in without the password and the 2FA
// code, and stays after a password change) or two-factor authentication turned on or off. Someone who got hold of a
// session for a while could use those to keep the account; the email lets the owner notice and undo it.
@Service
@RequiredArgsConstructor
public class SecurityNotices {

    private final ApplicationEventPublisher events;
    private final EmailService emailService;

    public record Notice(String email, String username, String subject, String title, String paragraph) {
    }

    public void passkeyAdded(User user, String name) {
        events.publishEvent(new Notice(user.getEmail(), user.getUsername(), "Passkey nou in contul tau - Licitatii.live",
                "Un passkey nou poate intra in contul tau",
                "In contul tau a fost adaugat passkey-ul \"" + name + "\". Cu el se poate intra in cont fara parola"
                        + " si fara codul de autentificare in doi pasi."));
    }

    public void twoFactorChanged(User user, boolean enabled) {
        events.publishEvent(enabled
                ? new Notice(user.getEmail(), user.getUsername(), "Autentificarea in doi pasi este activa - Licitatii.live",
                        "Autentificarea in doi pasi a fost activata",
                        "De acum, la intrarea in cont se cere si codul din aplicatia de autentificare.")
                : new Notice(user.getEmail(), user.getUsername(), "Autentificarea in doi pasi a fost oprita - Licitatii.live",
                        "Autentificarea in doi pasi a fost oprita",
                        "Contul tau nu mai cere codul din aplicatia de autentificare la intrare."));
    }

    // After the commit (a change that was rolled back sends nothing) and off the request's thread (SMTP can be slow)
    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void send(Notice notice) {
        emailService.send(notice.email(), notice.subject(), letter(notice));
    }

    EmailLetter letter(Notice notice) {
        return EmailLetter.to(notice.username())
                .kicker("SECURITATE")
                .title(notice.title())
                .paragraph(notice.paragraph())
                .button("Deschide setarile contului", emailService.link("/account?tab=settings"))
                .note("Daca nu tu ai facut asta, schimba-ti parola si verifica in Setari cont passkey-urile si"
                        + " autentificarea in doi pasi.");
    }
}
