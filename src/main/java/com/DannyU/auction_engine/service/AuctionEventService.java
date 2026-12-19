package com.DannyU.auction_engine.service;

import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CopyOnWriteArrayList;

// Tine evidenta browserelor conectate la /api/events si le trimite evenimentele licitatiilor (Server-Sent Events)
@Service
public class AuctionEventService {

    // Dupa 30 de minute conexiunea se inchide; browserul (EventSource) se reconecteaza singur
    private static final long TIMEOUT_MS = 30 * 60 * 1000L;

    // An open tab, the user it listens for (null = a visitor, or a tab without a valid ticket: public events only) and
    // the address Cloudflare saw (null without Cloudflare)
    private record Client(SseEmitter emitter, String username, String address) {
    }

    private final List<Client> clients = new CopyOnWriteArrayList<>();

    // Pings meant for one user (the client refetches what changed): sent only to the tabs of that user, never to
    // everyone - the public stream told any listener who got a notification or a message, and when, and who was typing
    static final Set<String> PERSONAL = Set.of("notification", "message", "typing", "read");

    // One thread sends every event, in order: a browser that stops reading can block a write until the socket's write
    // timeout, and that must not hold up the bid that published the event or the scheduler's thread (auctions
    // closing on time)
    private final java.util.concurrent.ExecutorService sender = java.util.concurrent.Executors.newSingleThreadExecutor(task -> {
        Thread thread = new Thread(task, "live-events");
        thread.setDaemon(true);
        return thread;
    });

    // The stream is public and every open tab holds a connection and receives every event: past this many, new tabs are
    // told to come back in a minute (the reconnect delay) instead of growing memory and the fan-out without limit
    static final int MAX_CLIENTS = 1000;
    // And one address may hold this many (a school or an office shares one address, so it is generous): otherwise a
    // single client could take every place and leave everyone else without live updates
    static final int MAX_PER_ADDRESS = 100;

    // username = the owner of the tab's event ticket, or null; address = ClientIp.cloudflare, or null
    public SseEmitter subscribe(String username, String address) {
        if (clients.size() >= MAX_CLIENTS || (address != null && openFrom(address) >= MAX_PER_ADDRESS)) {
            SseEmitter busy = new SseEmitter(1_000L);
            send(busy, SseEmitter.event().reconnectTime(60_000).comment("busy"));
            busy.complete();
            return busy;
        }
        SseEmitter emitter = new SseEmitter(TIMEOUT_MS);
        emitter.onCompletion(() -> remove(emitter));
        emitter.onTimeout(() -> remove(emitter));
        emitter.onError(e -> remove(emitter));
        clients.add(new Client(emitter, username, address));
        // Primul mesaj confirma browserului ca e conectat
        send(emitter, SseEmitter.event().name("connected").data("ok"));
        return emitter;
    }

    // Se apeleaza abia DUPA ce tranzactia a fost salvata in baza, ca browserul sa citeasca date actualizate.
    // fallbackExecution = evenimentul e trimis si cand e publicat in afara unei tranzactii.
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT, fallbackExecution = true)
    public void onAuctionEvent(AuctionEvent event) {
        sender.execute(() -> {
            for (Client client : clients) {
                if (deliversTo(event, client.username())) {
                    send(client.emitter(), SseEmitter.event().name(event.type()).data(event));
                }
            }
        });
    }

    // Public events go to every tab, a personal one only to the tabs of the user it names
    static boolean deliversTo(AuctionEvent event, String listener) {
        return !PERSONAL.contains(event.type()) || (event.username() != null && event.username().equals(listener));
    }

    // Un mesaj gol la 25 de secunde tine conexiunea deschisa si elimina browserele deconectate
    @Scheduled(fixedRate = 25_000)
    public void heartbeat() {
        sender.execute(() -> {
            for (Client client : clients) {
                send(client.emitter(), SseEmitter.event().comment("ping"));
            }
        });
    }

    public int connectedClients() {
        return clients.size();
    }

    private long openFrom(String address) {
        return clients.stream().filter(client -> address.equals(client.address())).count();
    }

    private void remove(SseEmitter emitter) {
        clients.removeIf(client -> client.emitter() == emitter);
    }

    private void send(SseEmitter emitter, SseEmitter.SseEventBuilder event) {
        try {
            emitter.send(event);
        } catch (IOException | IllegalStateException e) {
            // Browserul s-a deconectat
            remove(emitter);
        }
    }
}
