package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.LiveShow;
import com.DannyU.auction_engine.repository.LiveShowRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

// Video for live shows: the seller's camera goes straight from browser to browser (WebRTC), this class only
// passes the connection messages (offer / answer / ICE candidates). Each message waits in the private inbox of
// its recipient; the public event stream only says "peer X has mail" (SSE "rtc", no content), so SDP and IP
// addresses never reach other visitors. Viewer peers are random ids made by the browser (a capability).
// Everything is in memory, per instance. Peer-to-peer means the seller uploads one copy per viewer: max 8.
@Service
@RequiredArgsConstructor
public class LiveStreamService {

    static final int MAX_VIEWERS = 8;
    static final int MAX_INBOX = 200;
    static final int MAX_DATA = 20_000;
    // and at most this many characters waiting per peer (a real offer is a few KB, a candidate a few hundred bytes):
    // 200 messages of 20 000 characters in each of a show's 9 inboxes was ~36 MB of memory per show, so a few shows
    // fed made-up messages could run the 512 MB instance out of memory
    static final int MAX_INBOX_CHARS = 200_000;
    static final long MESSAGE_TTL_MS = 120_000;
    static final long HOST_TIMEOUT_MS = 45_000;
    // A viewer's browser checks the stream status every 8 s (about once a minute in a background tab): a place nobody
    // asked about for this long is freed. A closed laptop or a lost network never sent "leave", and a script could
    // otherwise fill all the places with made-up viewers for the whole show.
    public static final long VIEWER_TIMEOUT_MS = 180_000;
    private static final Set<String> KINDS = Set.of("offer", "answer", "ice");

    private final LiveShowRepository showRepository;
    private final ApplicationEventPublisher eventPublisher;

    private final Map<Integer, Stream> streams = new ConcurrentHashMap<>();
    private final Map<String, Deque<Signal>> inboxes = new ConcurrentHashMap<>();

    public record Signal(String from, String kind, String data, long at) {
    }

    public record Status(boolean live, int viewers, int maxViewers) {
    }

    private static final class Stream {
        final Map<String, Long> viewers = new ConcurrentHashMap<>(); // peer -> last time its browser asked
        volatile long hostSeen = System.currentTimeMillis();
        // the organizer, checked once when the stream starts: the host's browser polls every 3 s and a database
        // read each time kept the free database busy for the whole show
        volatile String seller;
    }

    public static String hostPeer(Integer showId) {
        return "host-" + showId;
    }

    public Status status(Integer showId) {
        Stream stream = streams.get(showId);
        return new Status(stream != null, stream == null ? 0 : stream.viewers.size(), MAX_VIEWERS);
    }

    // The viewer's periodic status check (with its id) keeps its place
    public Status status(Integer showId, String peer) {
        Stream stream = streams.get(showId);
        if (stream != null && peer != null) {
            stream.viewers.computeIfPresent(peer, (key, seen) -> System.currentTimeMillis());
        }
        return status(showId);
    }

    public Status start(Integer showId, String username) {
        requireSeller(showId, username);
        Stream started = streams.computeIfAbsent(showId, id -> new Stream());
        started.seller = username;
        started.hostSeen = System.currentTimeMillis();
        eventPublisher.publishEvent(AuctionEvent.stream(showId, true));
        return status(showId);
    }

    public void stop(Integer showId, String username) {
        requireSeller(showId, username);
        end(showId);
    }

    // A viewer wants the video: the host's browser gets a "join" and answers with an offer
    public Status join(Integer showId, String peer) {
        Stream stream = live(showId);
        checkPeer(peer);
        dropStale(showId, stream, System.currentTimeMillis());
        if (!stream.viewers.containsKey(peer) && stream.viewers.size() >= MAX_VIEWERS) {
            throw new IllegalArgumentException("Transmisiunea video are deja numarul maxim de " + MAX_VIEWERS + " privitori. Poti licita in continuare.");
        }
        stream.viewers.put(peer, System.currentTimeMillis());
        deliver(showId, hostPeer(showId), new Signal(peer, "join", null, System.currentTimeMillis()));
        return status(showId);
    }

    public void leave(Integer showId, String peer) {
        Stream stream = streams.get(showId);
        if (stream != null && peer != null && stream.viewers.remove(peer) != null) {
            inboxes.remove(peer);
            deliver(showId, hostPeer(showId), new Signal(peer, "leave", null, System.currentTimeMillis()));
        }
    }

    // offer / ICE from the host to one viewer, answer / ICE from a viewer to the host
    public void signal(Integer showId, String from, String to, String kind, String data, String username) {
        Stream stream = live(showId);
        if (!KINDS.contains(kind)) {
            throw new IllegalArgumentException("Mesaj video necunoscut.");
        }
        if (data == null || data.length() > MAX_DATA) {
            throw new IllegalArgumentException("Mesaj video invalid.");
        }
        String host = hostPeer(showId);
        if (host.equals(from)) {
            requireHost(stream, showId, username);
            if (!stream.viewers.containsKey(to)) {
                throw new IllegalArgumentException("Privitorul nu mai este conectat.");
            }
        } else if (!stream.viewers.containsKey(from) || !host.equals(to)) {
            throw new IllegalArgumentException("Nu esti conectat la aceasta transmisiune.");
        }
        deliver(showId, to, new Signal(from, kind, data, System.currentTimeMillis()));
    }

    // Takes the waiting messages of a peer (the host's inbox only for the seller)
    public List<Signal> inbox(Integer showId, String peer, String username) {
        if (hostPeer(showId).equals(peer)) {
            Stream stream = streams.get(showId);
            requireHost(stream, showId, username);
            if (stream != null) {
                stream.hostSeen = System.currentTimeMillis();
            }
        } else {
            checkPeer(peer);
        }
        Deque<Signal> inbox = inboxes.remove(peer);
        if (inbox == null) {
            return List.of();
        }
        synchronized (inbox) {
            long oldest = System.currentTimeMillis() - MESSAGE_TTL_MS;
            return inbox.stream().filter(signal -> signal.at() >= oldest).toList();
        }
    }

    // The seller closed the tab without stopping: end the stream once their browser stops polling
    @Scheduled(fixedRate = 15_000)
    public void cleanUp() {
        long now = System.currentTimeMillis();
        for (Map.Entry<Integer, Stream> entry : new ArrayList<>(streams.entrySet())) {
            if (now - entry.getValue().hostSeen > HOST_TIMEOUT_MS) {
                end(entry.getKey());
            }
        }
        dropStaleViewers(now);
        inboxes.values().removeIf(inbox -> {
            synchronized (inbox) {
                return inbox.isEmpty() || now - inbox.peekLast().at() > MESSAGE_TTL_MS;
            }
        });
    }

    // Frees the places of viewers whose browser stopped checking in; the host's browser closes their connection on "leave"
    public void dropStaleViewers(long now) {
        streams.forEach((showId, stream) -> dropStale(showId, stream, now));
    }

    private void dropStale(Integer showId, Stream stream, long now) {
        stream.viewers.forEach((peer, seen) -> {
            if (now - seen > VIEWER_TIMEOUT_MS && stream.viewers.remove(peer, seen)) {
                inboxes.remove(peer);
                deliver(showId, hostPeer(showId), new Signal(peer, "leave", null, now));
            }
        });
    }

    private void end(Integer showId) {
        Stream stream = streams.remove(showId);
        if (stream != null) {
            stream.viewers.keySet().forEach(inboxes::remove);
            inboxes.remove(hostPeer(showId));
            eventPublisher.publishEvent(AuctionEvent.stream(showId, false));
        }
    }

    private void deliver(Integer showId, String to, Signal signal) {
        Deque<Signal> inbox = inboxes.computeIfAbsent(to, key -> new ArrayDeque<>());
        synchronized (inbox) {
            inbox.addLast(signal);
            int chars = 0;
            for (Signal waiting : inbox) {
                chars += length(waiting);
            }
            // the oldest go first; the newest message always stays
            while (inbox.size() > 1 && (inbox.size() > MAX_INBOX || chars > MAX_INBOX_CHARS)) {
                chars -= length(inbox.pollFirst());
            }
        }
        eventPublisher.publishEvent(AuctionEvent.rtc(showId, to));
    }

    // "join" / "leave" carry no data
    private static int length(Signal signal) {
        return signal.data() == null ? 0 : signal.data().length();
    }

    private Stream live(Integer showId) {
        Stream stream = streams.get(showId);
        if (stream == null) {
            throw new IllegalArgumentException("Vanzatorul nu transmite video acum.");
        }
        return stream;
    }

    private static void checkPeer(String peer) {
        if (peer == null || !peer.matches("[a-f0-9-]{32,40}")) {
            throw new IllegalArgumentException("Identificator de privitor invalid.");
        }
    }

    // The organizer of a running stream is known from its start; otherwise the show is read
    private void requireHost(Stream stream, Integer showId, String username) {
        if (stream != null && stream.seller != null) {
            if (username == null || !username.equals(stream.seller)) {
                throw new IllegalArgumentException("Doar organizatorul poate transmite video.");
            }
            return;
        }
        requireSeller(showId, username);
    }

    private void requireSeller(Integer showId, String username) {
        LiveShow show = showRepository.findById(showId).orElseThrow(() -> new IllegalArgumentException("Licitatia live nu a fost gasita!"));
        if (username == null || !username.equals(show.getSellerUsername())) {
            throw new IllegalArgumentException("Doar organizatorul poate transmite video.");
        }
    }
}
