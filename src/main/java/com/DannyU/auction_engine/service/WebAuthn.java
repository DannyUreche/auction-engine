package com.DannyU.auction_engine.service;

import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPublicKeySpec;
import java.security.spec.RSAPublicKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Arrays;
import java.util.Base64;
import java.util.Map;

// The checks of the W3C Web Authentication spec that a passkey server must do (attestation "none": we trust the
// key the browser hands over at registration, then check every login signature with it).
//   clientDataJSON: right type, our challenge, our origin
//   authenticatorData: rpIdHash = SHA-256(our domain), user present (UP), user verified (UV) when asked
//   registration: the credential id and COSE public key (ES256 P-256 or RS256) from the attested data
//   login: signature over authenticatorData || SHA-256(clientDataJSON), and a growing sign counter
public final class WebAuthn {

    public static final int ES256 = -7;
    public static final int RS256 = -257;
    private static final int FLAG_UP = 0x01;
    private static final int FLAG_UV = 0x04;
    private static final int FLAG_AT = 0x40;

    private WebAuthn() {
    }

    public record AuthenticatorData(byte[] rpIdHash, int flags, long signCount, byte[] credentialId, PublicKey publicKey, int algorithm) {
        boolean userPresent() {
            return (flags & FLAG_UP) != 0;
        }

        boolean userVerified() {
            return (flags & FLAG_UV) != 0;
        }
    }

    public record NewCredential(byte[] credentialId, byte[] publicKey, int algorithm, long signCount, boolean userVerified) {
    }

    // ---------- Registration ----------

    public static NewCredential verifyRegistration(String clientDataJson, String attestationObject, byte[] challenge,
                                                   String origin, String rpId) {
        checkClientData(clientDataJson, "webauthn.create", challenge, origin);
        Object decoded = Cbor.decode(base64Url(attestationObject));
        if (!(decoded instanceof Map<?, ?> attestation) || !(attestation.get("authData") instanceof byte[] authData)) {
            throw invalid();
        }
        AuthenticatorData data = parseAuthenticatorData(authData, true);
        checkRpAndPresence(data, rpId);
        return new NewCredential(data.credentialId(), data.publicKey().getEncoded(), data.algorithm(), data.signCount(), data.userVerified());
    }

    // ---------- Login ----------

    // Returns the new sign counter; throws when anything doesn't match
    public static long verifyAssertion(String clientDataJson, String authenticatorData, String signature, byte[] challenge,
                                       String origin, String rpId, byte[] storedKey, int algorithm, long storedCount,
                                       boolean requireUserVerification) {
        byte[] clientData = checkClientData(clientDataJson, "webauthn.get", challenge, origin);
        byte[] authData = base64Url(authenticatorData);
        AuthenticatorData data = parseAuthenticatorData(authData, false);
        checkRpAndPresence(data, rpId);
        if (requireUserVerification && !data.userVerified()) {
            throw new IllegalArgumentException("Dispozitivul nu a confirmat ca esti tu (amprenta, fata sau PIN).");
        }
        try {
            Signature verifier = Signature.getInstance(algorithm == RS256 ? "SHA256withRSA" : "SHA256withECDSA");
            verifier.initVerify(KeyFactory.getInstance(algorithm == RS256 ? "RSA" : "EC").generatePublic(new X509EncodedKeySpec(storedKey)));
            verifier.update(authData);
            verifier.update(sha256(clientData));
            if (!verifier.verify(base64Url(signature))) {
                throw invalid();
            }
        } catch (GeneralSecurityException e) {
            throw invalid();
        }
        // A cloned authenticator would repeat or lower the counter (0 = the authenticator doesn't count)
        if ((data.signCount() != 0 || storedCount != 0) && data.signCount() <= storedCount) {
            throw new IllegalArgumentException("Passkey-ul pare copiat (contor de semnaturi invalid). Sterge-l si creeaza altul.");
        }
        return data.signCount();
    }

    // ---------- Parts ----------

    private static byte[] checkClientData(String clientDataJson, String type, byte[] challenge, String origin) {
        byte[] raw = base64Url(clientDataJson);
        String json = new String(raw, StandardCharsets.UTF_8);
        if (!type.equals(jsonString(json, "type")) || !base64UrlEncode(challenge).equals(jsonString(json, "challenge"))
                || !origin.equals(jsonString(json, "origin"))) {
            throw invalid();
        }
        return raw;
    }

    static AuthenticatorData parseAuthenticatorData(byte[] authData, boolean withCredential) {
        if (authData.length < 37) {
            throw invalid();
        }
        ByteBuffer buffer = ByteBuffer.wrap(authData);
        byte[] rpIdHash = new byte[32];
        buffer.get(rpIdHash);
        int flags = buffer.get() & 0xFF;
        long signCount = buffer.getInt() & 0xFFFFFFFFL;
        if (!withCredential) {
            return new AuthenticatorData(rpIdHash, flags, signCount, null, null, 0);
        }
        if ((flags & FLAG_AT) == 0 || authData.length < 55) {
            throw invalid();
        }
        buffer.position(buffer.position() + 16); // AAGUID: which authenticator model (not needed)
        int idLength = buffer.getShort() & 0xFFFF;
        if (idLength == 0 || idLength > 1023 || buffer.remaining() < idLength) {
            throw invalid();
        }
        byte[] credentialId = new byte[idLength];
        buffer.get(credentialId);
        Object[] coseKey = Cbor.decodeAt(authData, buffer.position());
        if (!(coseKey[0] instanceof Map<?, ?> key)) {
            throw invalid();
        }
        int algorithm = ((Number) key.get(3L)).intValue();
        return new AuthenticatorData(rpIdHash, flags, signCount, credentialId, publicKey(key, algorithm), algorithm);
    }

    private static void checkRpAndPresence(AuthenticatorData data, String rpId) {
        if (!Arrays.equals(data.rpIdHash(), sha256(rpId.getBytes(StandardCharsets.UTF_8))) || !data.userPresent()) {
            throw invalid();
        }
    }

    // COSE_Key (RFC 9053): kty 2 = EC2 (crv 1 = P-256, x, y), kty 3 = RSA (n, e)
    private static PublicKey publicKey(Map<?, ?> key, int algorithm) {
        try {
            long kty = ((Number) key.get(1L)).longValue();
            if (algorithm == ES256 && kty == 2 && Long.valueOf(1).equals(key.get(-1L))) {
                AlgorithmParameters parameters = AlgorithmParameters.getInstance("EC");
                parameters.init(new ECGenParameterSpec("secp256r1"));
                ECPoint point = new ECPoint(new BigInteger(1, (byte[]) key.get(-2L)), new BigInteger(1, (byte[]) key.get(-3L)));
                return KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(point, parameters.getParameterSpec(ECParameterSpec.class)));
            }
            if (algorithm == RS256 && kty == 3) {
                return KeyFactory.getInstance("RSA").generatePublic(
                        new RSAPublicKeySpec(new BigInteger(1, (byte[]) key.get(-1L)), new BigInteger(1, (byte[]) key.get(-2L))));
            }
        } catch (GeneralSecurityException | ClassCastException | NullPointerException e) {
            throw invalid();
        }
        throw new IllegalArgumentException("Tipul acesta de passkey nu este acceptat.");
    }

    // The value of a top-level string field of clientDataJSON (flat JSON written by the browser)
    public static String jsonString(String json, String field) {
        java.util.regex.Matcher matcher = java.util.regex.Pattern.compile("\"" + field + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"").matcher(json);
        return matcher.find() ? matcher.group(1).replace("\\/", "/") : null;
    }

    public static byte[] sha256(byte[] data) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(data);
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    public static byte[] base64Url(String text) {
        try {
            return Base64.getUrlDecoder().decode(text == null ? "" : text.trim().replace('+', '-').replace('/', '_').replace("=", ""));
        } catch (IllegalArgumentException e) {
            throw invalid();
        }
    }

    public static String base64UrlEncode(byte[] data) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(data);
    }

    private static IllegalArgumentException invalid() {
        return new IllegalArgumentException("Passkey-ul nu a putut fi verificat.");
    }
}
