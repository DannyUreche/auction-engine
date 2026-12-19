package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.dto.AuthResponse;
import com.DannyU.auction_engine.entity.Passkey;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.PasskeyRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.nio.ByteBuffer;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

// Passkeys: registering one from the account settings and logging in with it (usernameless, discoverable
// credentials). Each ceremony gets a one-time random challenge kept 5 minutes in memory. The relying party id is
// the domain of APP_BASE_URL (localhost locally); the browser's origin must be that address.
@Service
public class PasskeyService {

    static final int MAX_PER_USER = 10;
    private static final long CHALLENGE_MS = 5 * 60_000;
    private static final SecureRandom RANDOM = new SecureRandom();

    private final PasskeyRepository passkeyRepository;
    private final UserRepository userRepository;
    private final AuthService authService;
    private final SecurityNotices securityNotices;
    private final String rpId;
    private final Set<String> origins;
    static final int MAX_OPEN_CHALLENGES = 5000;
    private final Map<String, Challenge> challenges = new ConcurrentHashMap<>();

    private record Challenge(byte[] value, String username, long expiresAt) {
    }

    public record PasskeyView(Integer id, String name, LocalDateTime createdAt, LocalDateTime lastUsedAt) {
    }

    // Options for navigator.credentials.create / get, in the WebAuthn JSON shape (binary fields base64url)
    public record Options(String challengeId, Map<String, Object> publicKey) {
    }

    public record Credential(String id, String type, Map<String, String> response) {
    }

    public PasskeyService(PasskeyRepository passkeyRepository, UserRepository userRepository, AuthService authService,
                          SecurityNotices securityNotices, @Value("${app.base-url:http://localhost:5173}") String baseUrl) {
        this.passkeyRepository = passkeyRepository;
        this.userRepository = userRepository;
        this.authService = authService;
        this.securityNotices = securityNotices;
        URI uri = URI.create(baseUrl);
        this.rpId = uri.getHost();
        String origin = uri.getScheme() + "://" + uri.getHost() + (uri.getPort() > 0 ? ":" + uri.getPort() : "");
        // Locally the UI runs on Vite (5173) or is served by Spring (8080)
        this.origins = "localhost".equals(rpId)
                ? new java.util.LinkedHashSet<>(List.of(origin, "http://localhost:5173", "http://localhost:8080"))
                : Set.of(origin);
    }

    // ---------- Registration (logged in) ----------

    public Options registrationOptions(String username) {
        User user = find(username);
        if (passkeyRepository.countByUser_Id(user.getId()) >= MAX_PER_USER) {
            throw new IllegalArgumentException("Poti avea maxim " + MAX_PER_USER + " passkey-uri.");
        }
        String challengeId = newChallenge(username);
        List<Map<String, String>> exclude = passkeyRepository.findByUser_UsernameOrderByCreatedAtDesc(username).stream()
                .map(passkey -> Map.of("type", "public-key", "id", passkey.getCredentialId())).toList();
        return new Options(challengeId, Map.of(
                "challenge", WebAuthn.base64UrlEncode(challenges.get(challengeId).value()),
                "rp", Map.of("name", "Licitatii.live", "id", rpId),
                "user", Map.of("id", WebAuthn.base64UrlEncode(userHandle(user)), "name", user.getUsername(), "displayName", user.getUsername()),
                "pubKeyCredParams", List.of(Map.of("type", "public-key", "alg", WebAuthn.ES256), Map.of("type", "public-key", "alg", WebAuthn.RS256)),
                "timeout", 120_000,
                "attestation", "none",
                "authenticatorSelection", Map.of("residentKey", "required", "requireResidentKey", true, "userVerification", "required"),
                "excludeCredentials", exclude));
    }

    @Transactional
    public PasskeyView register(String username, String challengeId, String name, Credential credential) {
        User user = find(username);
        byte[] challenge = takeChallenge(challengeId, username);
        if (credential == null || credential.response() == null) {
            throw new IllegalArgumentException("Passkey-ul nu a putut fi verificat.");
        }
        String clientData = credential.response().get("clientDataJSON");
        WebAuthn.NewCredential created = WebAuthn.verifyRegistration(clientData, credential.response().get("attestationObject"), challenge,
                allowedOrigin(clientData), rpId);
        String credentialId = WebAuthn.base64UrlEncode(created.credentialId());
        if (!credentialId.equals(stripPadding(credential.id())) || passkeyRepository.findByCredentialId(credentialId).isPresent()) {
            throw new IllegalArgumentException("Passkey-ul nu a putut fi verificat.");
        }
        String cleanName = name == null || name.isBlank() ? "Passkey" : name.trim();
        Passkey passkey = new Passkey();
        passkey.setUser(user);
        passkey.setCredentialId(credentialId);
        passkey.setPublicKey(created.publicKey());
        passkey.setAlgorithm(created.algorithm());
        passkey.setSignCount(created.signCount());
        passkey.setName(cleanName.length() > 60 ? cleanName.substring(0, 60) : cleanName);
        PasskeyView saved = view(passkeyRepository.save(passkey));
        securityNotices.passkeyAdded(user, passkey.getName());
        return saved;
    }

    public List<PasskeyView> list(String username) {
        return passkeyRepository.findByUser_UsernameOrderByCreatedAtDesc(username).stream().map(PasskeyService::view).toList();
    }

    @Transactional
    public void delete(String username, Integer id) {
        Passkey passkey = passkeyRepository.findById(id).filter(p -> p.getUser().getUsername().equals(username))
                .orElseThrow(() -> new IllegalArgumentException("Passkey-ul nu a fost gasit!"));
        passkeyRepository.delete(passkey);
    }

    // ---------- Login (no account name needed: the device offers its passkeys for this site) ----------

    public Options loginOptions() {
        String challengeId = newChallenge(null);
        return new Options(challengeId, Map.of(
                "challenge", WebAuthn.base64UrlEncode(challenges.get(challengeId).value()),
                "rpId", rpId,
                "timeout", 120_000,
                "userVerification", "required",
                "allowCredentials", List.of()));
    }

    // The passkey proves possession of the device and the fingerprint/face/PIN: it replaces password + 2FA code
    @Transactional
    public AuthResponse login(String challengeId, Credential credential) {
        byte[] challenge = takeChallenge(challengeId, null);
        if (credential == null || credential.response() == null) {
            throw new IllegalArgumentException("Passkey-ul nu a putut fi verificat.");
        }
        Passkey passkey = passkeyRepository.findByCredentialId(stripPadding(credential.id()))
                .orElseThrow(() -> new IllegalArgumentException("Passkey-ul nu este inregistrat pe acest site. Intra cu parola si adauga-l din Setari cont."));
        Map<String, String> response = credential.response();
        String userHandle = response.get("userHandle");
        if (userHandle != null && !userHandle.isBlank()
                && !java.util.Arrays.equals(WebAuthn.base64Url(userHandle), userHandle(passkey.getUser()))) {
            throw new IllegalArgumentException("Passkey-ul nu a putut fi verificat.");
        }
        String clientData = response.get("clientDataJSON");
        long count = WebAuthn.verifyAssertion(clientData, response.get("authenticatorData"), response.get("signature"), challenge,
                allowedOrigin(clientData), rpId, passkey.getPublicKey(), passkey.getAlgorithm(), passkey.getSignCount(), true);
        passkey.setSignCount(count);
        passkey.setLastUsedAt(LocalDateTime.now());
        passkeyRepository.save(passkey);
        return authService.issueToken(passkey.getUser());
    }

    // ---------- Helpers ----------

    // The page that asked the browser must be ours (a phishing copy on another domain is refused here)
    private String allowedOrigin(String clientDataJson) {
        String origin = WebAuthn.jsonString(new String(WebAuthn.base64Url(clientDataJson), java.nio.charset.StandardCharsets.UTF_8), "origin");
        if (origin == null || !origins.contains(origin)) {
            throw new IllegalArgumentException("Passkey-ul nu a putut fi verificat.");
        }
        return origin;
    }

    int openChallenges() {
        return challenges.size();
    }

    private String newChallenge(String username) {
        long now = System.currentTimeMillis();
        challenges.values().removeIf(challenge -> challenge.expiresAt() < now);
        // Login options are public: cap the open challenges so nobody can fill the memory with them. When full the
        // oldest gives way (refusing new ones let anyone asking ~17 times a second block every passkey sign-in; this
        // way a sign-in that just asked still finishes unless the flood is far bigger)
        while (challenges.size() >= MAX_OPEN_CHALLENGES) {
            challenges.entrySet().stream().min(java.util.Comparator.comparingLong(entry -> entry.getValue().expiresAt()))
                    .ifPresent(oldest -> challenges.remove(oldest.getKey()));
        }
        byte[] value = new byte[32];
        RANDOM.nextBytes(value);
        String id = UUID.randomUUID().toString();
        challenges.put(id, new Challenge(value, username, now + CHALLENGE_MS));
        return id;
    }

    // One use only, and only by whoever asked for it
    private byte[] takeChallenge(String challengeId, String username) {
        Challenge challenge = challengeId == null ? null : challenges.remove(challengeId);
        if (challenge == null || challenge.expiresAt() < System.currentTimeMillis()
                || (challenge.username() == null ? username != null : !challenge.username().equals(username))) {
            throw new IllegalArgumentException("Cererea a expirat. Incearca din nou.");
        }
        return challenge.value();
    }

    // The WebAuthn user handle: the user id as 4 bytes (no personal data)
    private static byte[] userHandle(User user) {
        return ByteBuffer.allocate(4).putInt(user.getId()).array();
    }

    private static String stripPadding(String id) {
        return id == null ? "" : id.trim().replace('+', '-').replace('/', '_').replace("=", "");
    }

    private static PasskeyView view(Passkey passkey) {
        return new PasskeyView(passkey.getId(), passkey.getName(), passkey.getCreatedAt(), passkey.getLastUsedAt());
    }

    private User find(String username) {
        return userRepository.findByUsername(username).orElseThrow(() -> new IllegalArgumentException("Utilizatorul nu a fost gasit!"));
    }
}
