package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Notification;
import com.DannyU.auction_engine.repository.ItemRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.util.Optional;

// Emails the important notifications: outbid, auction won, item sold, the order steps and moderation decisions.
// Runs after the commit (no email for a rolled-back bid) and in the background (@Async). Each email is a receipt in
// the site's design (EmailLetter) with the item's photo, name and price when the notification is about an item.
@Component
@RequiredArgsConstructor
public class EmailNotificationListener {

    private final EmailService emailService;
    private final ItemRepository itemRepository;

    public record Email(String subject, EmailLetter letter) {
        public String text() {
            return letter.text();
        }
    }

    // A bidding war makes an "outbid" notification per bid, and the free email plan has a daily quota shared with the
    // confirmation, password and login-code emails: one outbid email per person and listing every 30 minutes and at
    // most 10 an hour per person (the bell and the push notification still come every time)
    static final long OUTBID_GAP_MILLIS = 30 * 60_000L;
    static final int OUTBID_PER_HOUR = 10;
    private static final long HOUR = 3_600_000L;
    private final java.util.Map<String, Long> lastOutbid = new java.util.concurrent.ConcurrentHashMap<>();
    private final java.util.Map<String, java.util.Deque<Long>> outbidSent = new java.util.concurrent.ConcurrentHashMap<>();

    boolean allowOutbidEmail(String username, Integer itemId) {
        long now = System.currentTimeMillis();
        java.util.Deque<Long> mine = outbidSent.computeIfAbsent(username, key -> new java.util.ArrayDeque<>());
        synchronized (mine) {
            while (!mine.isEmpty() && now - mine.peekFirst() > HOUR) {
                mine.pollFirst();
            }
            String key = username + ":" + itemId;
            Long last = lastOutbid.get(key);
            if ((last != null && now - last < OUTBID_GAP_MILLIS) || mine.size() >= OUTBID_PER_HOUR) {
                return false;
            }
            lastOutbid.put(key, now);
            mine.addLast(now);
            return true;
        }
    }

    @org.springframework.scheduling.annotation.Scheduled(fixedDelay = 600_000)
    public void forgetIdle() {
        RateWindows.forgetIdle(outbidSent, HOUR);
        long now = System.currentTimeMillis();
        lastOutbid.values().removeIf(at -> now - at > OUTBID_GAP_MILLIS);
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onNotification(Notification notification) {
        if (notification.getType() == Notification.Type.OUTBID
                && !allowOutbidEmail(notification.getUser().getUsername(), notification.getItemId())) {
            return;
        }
        buildEmail(notification).ifPresent(email ->
                emailService.send(notification.getUser().getEmail(), email.subject(), email.letter()));
    }

    // Which email (if any) a notification gets; NEW_BID and UNSOLD stay in the bell only
    public Optional<Email> buildEmail(Notification notification) {
        Notification.Type type = notification.getType();
        String subject = switch (type) {
            case OUTBID -> "Oferta ta a fost depasita";
            case WON -> "Felicitari, ai castigat licitatia!";
            case SOLD -> "Obiectul tau s-a vandut";
            case ORDER_SHIPPED -> "Obiectul tau a fost expediat";
            case ORDER_COMPLETED -> "Ai primit banii pentru vanzare";
            case ORDER_DISPUTE -> "Cumparatorul a deschis o disputa";
            case ORDER_RESOLVED -> "Actualizare despre comanda ta";
            case MODERATION -> "Decizie de moderare pe contul tau";
            default -> null;
        };
        if (subject == null) {
            return Optional.empty();
        }
        String stamp = switch (type) {
            case OUTBID -> "DEPASIT";
            case WON -> "ADJUDECAT";
            case SOLD -> "VANDUT";
            case ORDER_SHIPPED -> "EXPEDIAT";
            case ORDER_COMPLETED -> "PLATIT";
            case ORDER_DISPUTE -> "DISPUTA";
            case ORDER_RESOLVED -> "ACTUALIZARE";
            default -> "MODERARE";
        };
        Integer itemId = notification.getItemId();
        String link = itemId == null ? emailService.link(type == Notification.Type.MODERATION ? "/account?tab=settings" : "/")
                : emailService.link("/items/" + itemId);
        EmailLetter letter = EmailLetter.to(notification.getUser().getUsername())
                .kicker(type.name().startsWith("ORDER") ? "ACTUALIZARE COMANDA" : type == Notification.Type.MODERATION ? "MODERARE" : "LICITATIE")
                .stamp(stamp)
                .paragraph(notification.getMessage());
        Optional<ItemRepository.MailView> item = itemId == null ? Optional.empty() : itemRepository.mailView(itemId);
        item.ifPresent(view -> {
            letter.title(view.getName()).photo(view.getPhoto());
            if (type == Notification.Type.OUTBID) {
                letter.total("Pret actual", EmailLetter.money(view.getPrice()));
            } else if (type == Notification.Type.WON || type == Notification.Type.SOLD) {
                letter.total("Total", EmailLetter.money(view.getPrice())).verified(view.getHash());
            }
        });
        if (item.isEmpty()) {
            letter.title(subject);
        }
        letter.button(itemId == null ? "Deschide contul" : type.name().startsWith("ORDER") || type == Notification.Type.WON
                || type == Notification.Type.SOLD ? "Vezi comanda" : "Liciteaza din nou", link);
        if (type == Notification.Type.WON) {
            letter.note("Banii stau in escrow pana confirmi ca ai primit obiectul.");
        } else if (type == Notification.Type.SOLD) {
            letter.note("Banii ajung la tine dupa ce cumparatorul confirma primirea.");
        }
        letter.reason("Primesti acest email pentru notificarile contului tau pe Licitatii.live.");
        return Optional.of(new Email(subject + " - Licitatii.live", letter));
    }
}
