package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.JwtService;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.io.ByteArrayOutputStream;
import java.math.BigInteger;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;
import java.util.UUID;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Passkeys end to end with a software authenticator: a P-256 key, CBOR attestation, signed assertions.
// Also the attacks the checks exist for: another origin (phishing), a reused challenge, a cloned key's counter.
@SpringBootTest(properties = "app.base-url=http://localhost:5173")
@AutoConfigureMockMvc
@Transactional
class PasskeyApiTest {

    private static final String ORIGIN = "http://localhost:5173";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private UserRepository userRepository;

    @Test
    void registerThenLogInWithoutPassword() throws Exception {
        User user = user();
        String token = "Bearer " + jwtService.generateToken(user.getUsername());
        KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        KeyPair keys = generator.generateKeyPair();
        byte[] credentialId = UUID.randomUUID().toString().getBytes(StandardCharsets.UTF_8);
        String id = b64(credentialId);

        // Registration
        String options = mockMvc.perform(post("/api/users/me/passkeys/options").header("Authorization", token))
                .andExpect(jsonPath("$.publicKey.rp.id").value("localhost"))
                .andExpect(jsonPath("$.publicKey.authenticatorSelection.residentKey").value("required"))
                .andReturn().getResponse().getContentAsString();
        String challengeId = JsonPath.read(options, "$.challengeId");
        String challenge = JsonPath.read(options, "$.publicKey.challenge");
        byte[] authData = concat(rpIdHash(), new byte[]{0x45}, ByteBuffer.allocate(4).putInt(0).array(), new byte[16],
                ByteBuffer.allocate(2).putShort((short) credentialId.length).array(), credentialId, coseKey((ECPublicKey) keys.getPublic()));
        byte[] attestation = cborMap3("fmt", text("none"), "attStmt", new byte[]{(byte) 0xA0}, "authData", bytes(authData));
        String registration = "{\"challengeId\": \"%s\", \"name\": \"Laptop\", \"credential\": {\"id\": \"%s\", \"type\": \"public-key\", \"response\": {\"clientDataJSON\": \"%s\", \"attestationObject\": \"%s\"}}}"
                .formatted(challengeId, id, b64(clientData("webauthn.create", challenge, ORIGIN)), b64(attestation));
        send("/api/users/me/passkeys", token, registration).andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Laptop"));
        // The same challenge can't be used twice
        send("/api/users/me/passkeys", token, registration).andExpect(jsonPath("$.eroare").value("Cererea a expirat. Incearca din nou."));
        mockMvc.perform(get("/api/users/me/passkeys").header("Authorization", token)).andExpect(jsonPath("$.length()").value(1));

        // Login: no username, the signature proves it
        login(keys, id, 1, ORIGIN, user).andExpect(status().isOk()).andExpect(jsonPath("$.token").isNotEmpty());
        // A phishing site gets a signature for its own origin, which we refuse
        login(keys, id, 2, "https://licitatii-live.evil.example", user).andExpect(status().isBadRequest());
        // A cloned authenticator repeats an old counter
        login(keys, id, 1, ORIGIN, user).andExpect(jsonPath("$.eroare").value(org.hamcrest.Matchers.containsString("copiat")));
        login(keys, id, 5, ORIGIN, user).andExpect(status().isOk());
    }

    private ResultActions login(KeyPair keys, String id, int counter, String origin, User user) throws Exception {
        String options = mockMvc.perform(post("/api/auth/passkey/options")).andReturn().getResponse().getContentAsString();
        String challenge = JsonPath.read(options, "$.publicKey.challenge");
        byte[] authData = concat(rpIdHash(), new byte[]{0x05}, ByteBuffer.allocate(4).putInt(counter).array());
        byte[] clientData = clientData("webauthn.get", challenge, origin);
        Signature signer = Signature.getInstance("SHA256withECDSA");
        signer.initSign(keys.getPrivate());
        signer.update(authData);
        signer.update(MessageDigest.getInstance("SHA-256").digest(clientData));
        String body = "{\"challengeId\": \"%s\", \"credential\": {\"id\": \"%s\", \"type\": \"public-key\", \"response\": {\"clientDataJSON\": \"%s\", \"authenticatorData\": \"%s\", \"signature\": \"%s\", \"userHandle\": \"%s\"}}}"
                .formatted(JsonPath.read(options, "$.challengeId"), id, b64(clientData), b64(authData), b64(signer.sign()),
                        b64(ByteBuffer.allocate(4).putInt(user.getId()).array()));
        return send("/api/auth/passkey", null, body);
    }

    private ResultActions send(String url, String token, String body) throws Exception {
        var request = post(url).contentType(MediaType.APPLICATION_JSON).content(body);
        if (token != null) {
            request.header("Authorization", token);
        }
        return mockMvc.perform(request);
    }

    private static byte[] clientData(String type, String challenge, String origin) {
        return ("{\"type\":\"" + type + "\",\"challenge\":\"" + challenge + "\",\"origin\":\"" + origin + "\",\"crossOrigin\":false}")
                .getBytes(StandardCharsets.UTF_8);
    }

    private static byte[] rpIdHash() throws Exception {
        return MessageDigest.getInstance("SHA-256").digest("localhost".getBytes(StandardCharsets.UTF_8));
    }

    // COSE EC2 key: {1: 2, 3: -7, -1: 1, -2: x, -3: y}
    private static byte[] coseKey(ECPublicKey key) {
        byte[] x = fixed(key.getW().getAffineX());
        byte[] y = fixed(key.getW().getAffineY());
        return concat(new byte[]{(byte) 0xA5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21}, bytes(x), new byte[]{0x22}, bytes(y));
    }

    private static byte[] fixed(BigInteger value) {
        byte[] raw = value.toByteArray();
        byte[] out = new byte[32];
        System.arraycopy(raw, Math.max(0, raw.length - 32), out, Math.max(0, 32 - raw.length), Math.min(32, raw.length));
        return out;
    }

    // CBOR pieces: byte string, text, a map with 3 text keys
    private static byte[] bytes(byte[] data) {
        return concat(header(2, data.length), data);
    }

    private static byte[] text(String value) {
        byte[] data = value.getBytes(StandardCharsets.UTF_8);
        return concat(header(3, data.length), data);
    }

    private static byte[] cborMap3(String k1, byte[] v1, String k2, byte[] v2, String k3, byte[] v3) {
        return concat(new byte[]{(byte) 0xA3}, text(k1), v1, text(k2), v2, text(k3), v3);
    }

    private static byte[] header(int major, int length) {
        if (length < 24) {
            return new byte[]{(byte) (major << 5 | length)};
        }
        if (length < 256) {
            return new byte[]{(byte) (major << 5 | 24), (byte) length};
        }
        return new byte[]{(byte) (major << 5 | 25), (byte) (length >> 8), (byte) length};
    }

    private static byte[] concat(byte[]... parts) {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (byte[] part : parts) {
            out.writeBytes(part);
        }
        return out.toByteArray();
    }

    private static String b64(byte[] data) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(data);
    }

    private User user() {
        User user = new User();
        user.setUsername("passkey_" + UUID.randomUUID().toString().substring(0, 8));
        user.setEmail(user.getUsername() + "@test.ro");
        user.setPassword("x");
        return userRepository.save(user);
    }
}
