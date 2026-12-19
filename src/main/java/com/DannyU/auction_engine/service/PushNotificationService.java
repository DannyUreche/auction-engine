package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.AppSetting;
import com.DannyU.auction_engine.entity.Notification;
import com.DannyU.auction_engine.entity.PushSubscription;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.AppSettingRepository;
import com.DannyU.auction_engine.repository.PushSubscriptionRepository;
import jakarta.annotation.PostConstruct;
import lombok.extern.slf4j.Slf4j;
import org.bouncycastle.jce.provider.BouncyCastleProvider;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Security;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;

// Web Push: every notification (bell) is also sent to the devices where the user turned on push
// notifications, so it arrives on the phone even when the site is closed.
// The VAPID key pair (identifies this server to the push services) is generated once and kept in the DB.
@Slf4j
@Service
public class PushNotificationService {

    private static final String PUBLIC_KEY = "vapid.public";
    private static final String PRIVATE_KEY = "vapid.private";

    private final PushSubscriptionRepository subscriptionRepository;
    private final AppSettingRepository settingRepository;
    private volatile nl.martijndwars.webpush.PushService pushService;
    private volatile String publicKey;

    public PushNotificationService(PushSubscriptionRepository subscriptionRepository, AppSettingRepository settingRepository) {
        this.subscriptionRepository = subscriptionRepository;
        this.settingRepository = settingRepository;
    }

    @PostConstruct
    void init() {
        if (Security.getProvider(BouncyCastleProvider.PROVIDER_NAME) == null) {
            Security.addProvider(new BouncyCastleProvider());
        }
    }

    // The keys live in the database: read (or made) once it can be used (DatabaseStartup), at startup or when it
    // answers again after the app started without it. Until then nothing can be sent (no notifications are made either).
    @EventListener(DatabaseStartup.Ready.class)
    @Order(0)
    public void loadKeys() {
        try {
            loadOrCreateKeys();
        } catch (Exception e) {
            log.warn("Push keys not loaded: {}", e.getMessage());
        }
    }

    private void loadOrCreateKeys() throws Exception {
        String publicKey = settingRepository.findById(PUBLIC_KEY).map(AppSetting::getValue).orElse(null);
        String privateKey = settingRepository.findById(PRIVATE_KEY).map(AppSetting::getValue).orElse(null);
        if (publicKey == null || privateKey == null) {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
            generator.initialize(new ECGenParameterSpec("secp256r1"));
            KeyPair pair = generator.generateKeyPair();
            ECPublicKey pub = (ECPublicKey) pair.getPublic();
            byte[] raw = new byte[65];
            raw[0] = 0x04; // uncompressed point: 0x04 | X | Y
            System.arraycopy(unsigned32(pub.getW().getAffineX()), 0, raw, 1, 32);
            System.arraycopy(unsigned32(pub.getW().getAffineY()), 0, raw, 33, 32);
            publicKey = base64Url(raw);
            privateKey = base64Url(unsigned32(((ECPrivateKey) pair.getPrivate()).getS()));
            save(PUBLIC_KEY, publicKey);
            save(PRIVATE_KEY, privateKey);
        }
        pushService = new nl.martijndwars.webpush.PushService(publicKey, privateKey, "mailto:no-reply@licitatii.live");
        this.publicKey = publicKey;
    }

    public String publicKey() {
        return publicKey;
    }

    // The server sends a request to every saved endpoint, so it must be a real browser push service - otherwise anyone
    // could make the server call internal addresses (SSRF). Chrome/Edge/Opera/Samsung use FCM, Firefox Mozilla's
    // service, Safari Apple's, old Edge Windows' WNS.
    static final java.util.List<String> PUSH_HOSTS = java.util.List.of("fcm.googleapis.com", "android.googleapis.com",
            ".push.services.mozilla.com", ".push.apple.com", ".notify.windows.com");

    static boolean isPushServiceUrl(String endpoint) {
        try {
            java.net.URI uri = new java.net.URI(endpoint);
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(java.util.Locale.ROOT);
            return "https".equals(uri.getScheme()) && uri.getPort() == -1 && uri.getUserInfo() == null
                    && PUSH_HOSTS.stream().anyMatch(allowed -> allowed.startsWith(".") ? host.endsWith(allowed) : host.equals(allowed));
        } catch (java.net.URISyntaxException e) {
            return false;
        }
    }

    public static final int MAX_PER_USER = 10;

    @Transactional
    public void subscribe(User user, String endpoint, String p256dh, String auth) {
        if (endpoint == null || endpoint.length() > 1000 || !isPushServiceUrl(endpoint)
                || p256dh == null || p256dh.length() > 200 || auth == null || auth.length() > 100) {
            throw new IllegalArgumentException("Adresa de notificari a browserului nu este valida.");
        }
        PushSubscription subscription = subscriptionRepository.findByEndpoint(endpoint).orElseGet(PushSubscription::new);
        subscription.setUser(user);
        subscription.setEndpoint(endpoint);
        subscription.setP256dh(p256dh);
        subscription.setAuth(auth);
        subscriptionRepository.save(subscription);
        // A browser keeps one endpoint, so more than a handful per account are old devices or abuse (each one is a
        // stored row and a request per notification): keep the newest
        java.util.List<PushSubscription> own = subscriptionRepository.findByUserId(user.getId());
        if (own.size() > MAX_PER_USER) {
            own.stream()
                    .filter(other -> !other.getId().equals(subscription.getId()))
                    .sorted(java.util.Comparator.comparing(PushSubscription::getId))
                    .limit(own.size() - MAX_PER_USER)
                    .forEach(subscriptionRepository::delete);
        }
    }

    // Only your own subscription (anyone could otherwise switch off someone else's notifications)
    @Transactional
    public void unsubscribe(String endpoint, String username) {
        subscriptionRepository.findByEndpoint(endpoint)
                .filter(subscription -> subscription.getUser().getUsername().equals(username))
                .ifPresent(subscriptionRepository::delete);
    }

    @Async
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void onNotification(Notification notification) {
        if (pushService == null) {
            return; // the keys aren't loaded (database unavailable since startup)
        }
        String url = notification.getItemId() == null ? "/account" : "/items/" + notification.getItemId();
        String payload = "{\"title\":\"Licitatii.live\",\"body\":" + json(notification.getMessage()) + ",\"url\":" + json(url) + "}";
        for (PushSubscription subscription : subscriptionRepository.findByUserId(notification.getUser().getId())) {
            try {
                java.util.concurrent.Future<org.apache.http.HttpResponse> sending = pushService.sendAsync(new nl.martijndwars.webpush.Notification(
                        subscription.getEndpoint(), subscription.getP256dh(), subscription.getAuth(), payload.getBytes(StandardCharsets.UTF_8)));
                org.apache.http.HttpResponse response;
                try {
                    // the library sets no time limit (send() waits forever), and this thread is shared with the emails
                    response = sending.get(30, java.util.concurrent.TimeUnit.SECONDS);
                } catch (java.util.concurrent.TimeoutException e) {
                    sending.cancel(true);
                    throw e;
                }
                int status = response.getStatusLine().getStatusCode();
                // The browser unsubscribed (or the subscription expired): forget it
                if (status == 404 || status == 410) {
                    subscriptionRepository.delete(subscription);
                }
            } catch (Exception e) {
                log.warn("Push notification to {} failed: {}", notification.getUser().getUsername(), e.getMessage());
            }
        }
    }

    private void save(String key, String value) {
        AppSetting setting = new AppSetting();
        setting.setKey(key);
        setting.setValue(value);
        settingRepository.save(setting);
    }

    // Big-endian, exactly 32 bytes (BigInteger may add a sign byte or be shorter)
    private static byte[] unsigned32(BigInteger value) {
        byte[] bytes = value.toByteArray();
        byte[] result = new byte[32];
        int length = Math.min(bytes.length, 32);
        System.arraycopy(bytes, bytes.length - length, result, 32 - length, length);
        return result;
    }

    private static String base64Url(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String json(String text) {
        StringBuilder out = new StringBuilder("\"");
        for (char c : text.toCharArray()) {
            switch (c) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\n' -> out.append("\\n");
                default -> out.append(c < 0x20 ? String.format("\\u%04x", (int) c) : String.valueOf(c));
            }
        }
        return out.append('"').toString();
    }
}
