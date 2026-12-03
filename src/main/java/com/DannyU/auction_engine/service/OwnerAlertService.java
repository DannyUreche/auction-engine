package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.math.BigDecimal;

// Emails the site's admins (app.admin-usernames, at their account addresses) about money moving on the site:
//   - every purchase: an auction won, "Cumpara acum" or an accepted private offer (OrderService.open)
//   - every card top-up paid through Stripe (CardTopUpService)
// Sent after the commit and in the background, like the other emails; demo and load-test accounts are left out, so
// generating demo data doesn't flood the inbox. Without MAIL_HOST the emails are only logged (EmailService).
@Component
@RequiredArgsConstructor
public class OwnerAlertService {

    public record Purchase(Integer orderId, Integer itemId, String itemName, String buyer, String seller, BigDecimal amount) {
    }

    public record CardPayment(String username, BigDecimal amount, boolean testMode) {
    }

    private final AdminAccess adminAccess;
    private final UserRepository userRepository;
    private final EmailService emailService;

    // Purchases between demo or load-test users are not real activity
    public static boolean isReal(User user) {
        return user != null && !user.getEmail().endsWith("@demo.licitatii.live") && !user.getUsername().startsWith("load_");
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onPurchase(Purchase purchase) {
        toAdmins("Vanzare noua: " + purchase.itemName() + " (" + purchase.amount() + " RON)",
                purchase.buyer() + " a cumparat \"" + purchase.itemName() + "\" de la " + purchase.seller() + " cu "
                        + purchase.amount() + " RON.\n\n"
                        + "Comanda #" + purchase.orderId() + ": banii stau in escrow pana cand cumparatorul confirma primirea.\n"
                        + "Obiectul: " + emailService.link("/items/" + purchase.itemId()) + "\n");
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onCardPayment(CardPayment payment) {
        toAdmins("Plata cu cardul: " + payment.amount() + " RON" + (payment.testMode() ? " (mod test)" : ""),
                payment.username() + " si-a alimentat portofelul cu " + payment.amount() + " RON prin Stripe"
                        + (payment.testMode() ? " (mod test, fara bani reali)" : "") + ".\n");
    }

    private void toAdmins(String subject, String text) {
        for (String username : adminAccess.usernames()) {
            userRepository.findByUsername(username).filter(admin -> !admin.isBlocked()).ifPresent(admin ->
                    emailService.send(admin.getEmail(), subject + " - Licitatii.live",
                            "Salut, " + admin.getUsername() + "!\n\n" + text + "\n-- \nLicitatii.live (email trimis administratorilor)"));
        }
    }
}
