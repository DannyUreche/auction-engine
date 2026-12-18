package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.math.BigDecimal;
import java.util.Optional;

// Emails the site's admins (app.admin-usernames, at their account addresses) about money moving on the site:
//   - every purchase: an auction won, "Cumpara acum" or an accepted private offer (OrderService.open)
//   - every order that ends: money released to the seller, refunded to the buyer, or a dispute opened (OrderService)
//   - every card top-up paid through Stripe (CardTopUpService)
// Sent after the commit and in the background, like the other emails; demo and load-test accounts are left out, so
// generating demo data doesn't flood the inbox. Without MAIL_HOST the emails are only logged (EmailService).
@Component
@RequiredArgsConstructor
public class OwnerAlertService {

    public record Purchase(Integer orderId, Integer itemId, String itemName, String buyer, String seller, BigDecimal amount) {
    }

    // An order that changed for good: COMPLETED (seller paid), REFUNDED (buyer paid back) or DISPUTED (needs an admin)
    public record OrderUpdate(Kind kind, Integer orderId, Integer itemId, String itemName, String buyer, String seller,
                              BigDecimal amount, String detail) {
        public enum Kind { COMPLETED, REFUNDED, DISPUTED }
    }

    public record CardPayment(String username, BigDecimal amount, boolean testMode) {
    }

    private static final String REASON = "Primesti acest email pentru ca esti administrator pe Licitatii.live.";

    private final AdminAccess adminAccess;
    private final UserRepository userRepository;
    private final EmailService emailService;
    private final ItemRepository itemRepository;
    // Two accounts selling cheap items to each other could otherwise use up the daily email quota (shared with the
    // confirmation, password and login-code emails): at most this many alerts an hour, the rest stay in the admin page
    @org.springframework.beans.factory.annotation.Value("${app.owner-alerts.max-per-hour:40}")
    private int maxPerHour = 40;
    private final java.util.Deque<Long> sentTimes = new java.util.ArrayDeque<>();

    // Purchases between demo or load-test users are not real activity
    public static boolean isReal(User user) {
        return user != null && !user.getEmail().endsWith("@demo.licitatii.live") && !user.getUsername().startsWith("load_");
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onPurchase(Purchase purchase) {
        Optional<ItemRepository.MailView> item = itemRepository.mailView(purchase.itemId());
        EmailLetter letter = EmailLetter.to(null)
                .kicker("CHITANTA DE VANZARE #" + purchase.orderId())
                .photo(item.map(ItemRepository.MailView::getPhoto).orElse(null))
                .stamp("ADJUDECAT")
                .title(purchase.itemName())
                .paragraph(purchase.buyer() + " a cumparat \"" + purchase.itemName() + "\" de la " + purchase.seller() + ".")
                .row("Cumparator", purchase.buyer())
                .row("Vanzator", purchase.seller())
                .row("Comanda", "#" + purchase.orderId())
                .total("Total", EmailLetter.money(purchase.amount()))
                .verified(item.map(ItemRepository.MailView::getHash).orElse(null))
                .note("Banii stau in escrow pana cand cumparatorul confirma primirea.")
                .button("Vezi comanda", emailService.link("/items/" + purchase.itemId()))
                .reason(REASON);
        toAdmins("Vanzare noua: " + purchase.itemName() + " (" + purchase.amount() + " RON)", letter);
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onOrderUpdate(OrderUpdate update) {
        String subject;
        String stamp;
        String paragraph;
        switch (update.kind()) {
            case COMPLETED -> {
                subject = "Bani eliberati: ";
                stamp = "PLATIT";
                paragraph = update.seller() + " a primit banii pentru \"" + update.itemName() + "\".";
            }
            case REFUNDED -> {
                subject = "Rambursare: ";
                stamp = "RAMBURSAT";
                paragraph = update.buyer() + " a primit inapoi banii pentru \"" + update.itemName() + "\".";
            }
            default -> {
                subject = "Disputa deschisa: ";
                stamp = "DISPUTA";
                paragraph = update.buyer() + " a deschis o disputa pentru \"" + update.itemName()
                        + "\". Banii raman blocati pana decizi tu, in pagina de administrare (tab-ul Dispute).";
            }
        }
        Optional<ItemRepository.MailView> item = itemRepository.mailView(update.itemId());
        EmailLetter letter = EmailLetter.to(null)
                .kicker("COMANDA #" + update.orderId())
                .photo(item.map(ItemRepository.MailView::getPhoto).orElse(null))
                .stamp(stamp)
                .title(update.itemName())
                .paragraph(paragraph)
                .row("Cumparator", update.buyer())
                .row("Vanzator", update.seller())
                .row(update.kind() == OrderUpdate.Kind.DISPUTED ? "Motiv" : "Detalii", update.detail())
                .total("Total", EmailLetter.money(update.amount()))
                .button(update.kind() == OrderUpdate.Kind.DISPUTED ? "Rezolva disputa" : "Vezi comanda",
                        emailService.link(update.kind() == OrderUpdate.Kind.DISPUTED ? "/admin" : "/items/" + update.itemId()))
                .reason(REASON);
        toAdmins(subject + update.itemName() + " (" + update.amount() + " RON)", letter);
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onCardPayment(CardPayment payment) {
        EmailLetter letter = EmailLetter.to(null)
                .kicker("PLATA CU CARDUL")
                .stamp(payment.testMode() ? "MOD TEST" : "PLATIT")
                .title("Alimentare portofel")
                .paragraph(payment.username() + " si-a alimentat portofelul cu " + payment.amount() + " RON prin Stripe"
                        + (payment.testMode() ? " (mod test, fara bani reali)" : "") + ".")
                .row("Utilizator", payment.username())
                .row("Procesator", "Stripe")
                .total("Total", EmailLetter.money(payment.amount()))
                .button("Deschide site-ul", emailService.link("/"))
                .reason(REASON);
        toAdmins("Plata cu cardul: " + payment.amount() + " RON" + (payment.testMode() ? " (mod test)" : ""), letter);
    }

    private void toAdmins(String subject, EmailLetter letter) {
        if (!underHourlyCap()) {
            return;
        }
        for (String username : adminAccess.usernames()) {
            userRepository.findByUsername(username).filter(admin -> !admin.isBlocked()).ifPresent(admin ->
                    emailService.send(admin.getEmail(), subject + " - Licitatii.live", letter));
        }
    }

    private boolean underHourlyCap() {
        long now = System.currentTimeMillis();
        synchronized (sentTimes) {
            while (!sentTimes.isEmpty() && now - sentTimes.peekFirst() > 3_600_000L) {
                sentTimes.pollFirst();
            }
            if (sentTimes.size() >= maxPerHour) {
                return false;
            }
            sentTimes.addLast(now);
            return true;
        }
    }
}
