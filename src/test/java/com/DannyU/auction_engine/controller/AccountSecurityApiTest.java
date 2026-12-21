package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.EmailLetter;
import com.DannyU.auction_engine.service.EmailService;
import com.DannyU.auction_engine.service.GoogleTokenVerifier;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doNothing;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Email confirmation (with sending emails "configured") and "Sign in with Google" (Google is mocked)
@SpringBootTest(properties = {"spring.mail.host=localhost", "app.auth.require-email-confirmation=true"})
@AutoConfigureMockMvc
@Transactional
class AccountSecurityApiTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private UserRepository userRepository;
    @MockitoSpyBean
    private EmailService emailService;
    @MockitoBean
    private GoogleTokenVerifier googleTokenVerifier;
    @Autowired
    private org.springframework.security.crypto.password.PasswordEncoder passwordEncoder;

    @Test
    void newAccountsMustConfirmTheirEmailWithTheCodeBeforeLoggingIn() throws Exception {
        doNothing().when(emailService).send(anyString(), anyString(), any(EmailLetter.class));
        String username = "confirm_" + UUID.randomUUID().toString().substring(0, 8);
        String email = username + "@test.ro";

        post("/api/auth/register", "{\"username\": \"" + username + "\", \"email\": \"" + email + "\", \"password\": \"parola123\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.verificationRequired").value(true))
                .andExpect(jsonPath("$.email").value(email));
        // the right password is not enough: the code step comes first, and no token
        post("/api/auth/login", "{\"username\": \"" + username + "\", \"password\": \"parola123\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.emailVerificationRequired").value(true))
                .andExpect(jsonPath("$.email").value(email))
                .andExpect(jsonPath("$.token").doesNotExist());
        // a wrong password says nothing about the account
        post("/api/auth/login", "{\"username\": \"" + username + "\", \"password\": \"gresita1\"}")
                .andExpect(status().isBadRequest());

        // the login sent a new code, which replaced the first one
        ArgumentCaptor<EmailLetter> letters = ArgumentCaptor.forClass(EmailLetter.class);
        verify(emailService, org.mockito.Mockito.times(2)).send(eq(email), anyString(), letters.capture());
        String first = codeIn(letters.getAllValues().get(0));
        String code = codeIn(letters.getAllValues().get(1));

        if (!first.equals(code)) {
            post("/api/auth/verify-email/code", "{\"email\": \"" + email + "\", \"code\": \"" + first + "\"}").andExpect(status().isBadRequest());
        }
        post("/api/auth/verify-email/code", "{\"email\": \"" + email + "\", \"code\": \"" + code + "\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty());
        assertThat(userRepository.findByEmail(email)).hasValueSatisfying(user -> assertThat(user.isEmailVerified()).isTrue());
        // single use, and the password still works afterwards
        post("/api/auth/verify-email/code", "{\"email\": \"" + email + "\", \"code\": \"" + code + "\"}").andExpect(status().isBadRequest());
        post("/api/auth/login", "{\"username\": \"" + username + "\", \"password\": \"parola123\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty());
    }

    @Test
    void wrongConfirmationCodesAreLimited() throws Exception {
        doNothing().when(emailService).send(anyString(), anyString(), any(EmailLetter.class));
        String username = "cod_" + UUID.randomUUID().toString().substring(0, 8);
        String email = username + "@test.ro";
        post("/api/auth/register", "{\"username\": \"" + username + "\", \"email\": \"" + email + "\", \"password\": \"parola123\"}")
                .andExpect(status().isOk());
        ArgumentCaptor<EmailLetter> letter = ArgumentCaptor.forClass(EmailLetter.class);
        verify(emailService).send(eq(email), anyString(), letter.capture());
        String code = codeIn(letter.getValue());
        String wrong = code.equals("000000") ? "111111" : "000000";
        for (int i = 0; i < 5; i++) {
            post("/api/auth/verify-email/code", "{\"email\": \"" + email + "\", \"code\": \"" + wrong + "\"}").andExpect(status().isBadRequest());
        }
        // even the right code waits now
        post("/api/auth/verify-email/code", "{\"email\": \"" + email + "\", \"code\": \"" + code + "\"}").andExpect(status().isTooManyRequests());
    }

    private static String codeIn(EmailLetter letter) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("\\b(\\d{6})\\b").matcher(letter.text());
        assertThat(m.find()).isTrue();
        return m.group(1);
    }

    @Test
    void googleSignInCreatesOrReusesTheAccountWithTheSameEmail() throws Exception {
        String email = "google_" + UUID.randomUUID().toString().substring(0, 8) + "@gmail.com";
        when(googleTokenVerifier.isEnabled()).thenReturn(true);
        when(googleTokenVerifier.clientId()).thenReturn("client-test");
        when(googleTokenVerifier.verify("token-bun")).thenReturn(new GoogleTokenVerifier.GoogleProfile(email, "Ana"));

        mockMvc.perform(get("/api/auth/google/config")).andExpect(jsonPath("$.clientId").value("client-test"));
        post("/api/auth/google", "{\"credential\": \"token-bun\"}").andExpect(status().isOk()).andExpect(jsonPath("$.token").isNotEmpty());
        post("/api/auth/google", "{\"credential\": \"token-bun\"}").andExpect(status().isOk());

        assertThat(userRepository.findByEmail(email)).hasValueSatisfying(user -> {
            assertThat(user.getUsername()).startsWith("google_");
            assertThat(user.isEmailVerified()).isTrue();
        });
    }

    @Test
    void anUnconfirmedAccountWithTheSameEmailLosesItsPasswordWhenTheOwnerSignsIn() throws Exception {
        // someone opened an account with another person's address and never confirmed it...
        String email = "preluat_" + UUID.randomUUID().toString().substring(0, 8) + "@gmail.com";
        com.DannyU.auction_engine.entity.User stranger = new com.DannyU.auction_engine.entity.User();
        stranger.setUsername("strain_" + UUID.randomUUID().toString().substring(0, 8));
        stranger.setEmail(email);
        stranger.setPassword(passwordEncoder.encode("parola-strain"));
        stranger.setEmailVerified(false);
        userRepository.save(stranger);
        when(googleTokenVerifier.isEnabled()).thenReturn(true);
        when(googleTokenVerifier.verify("token-proprietar")).thenReturn(new GoogleTokenVerifier.GoogleProfile(email, "Proprietar"));

        // ...then the owner of the address signs in with Google and gets that account
        post("/api/auth/google", "{\"credential\": \"token-proprietar\"}").andExpect(status().isOk());
        // the stranger's password must not open it any more
        post("/api/auth/login", "{\"username\": \"" + stranger.getUsername() + "\", \"password\": \"parola-strain\"}")
                .andExpect(status().is4xxClientError());
    }

    @Test
    void googleSignInStillAsksForTheTwoFactorCode() throws Exception {
        String email = "doipasi_" + UUID.randomUUID().toString().substring(0, 8) + "@gmail.com";
        com.DannyU.auction_engine.entity.User user = new com.DannyU.auction_engine.entity.User();
        user.setUsername("doipasi_" + UUID.randomUUID().toString().substring(0, 8));
        user.setEmail(email);
        user.setPassword(passwordEncoder.encode("parola123"));
        user.setTwoFactorSecret("JBSWY3DPEHPK3PXP");
        user.setTwoFactorEnabled(true);
        userRepository.save(user);
        when(googleTokenVerifier.isEnabled()).thenReturn(true);
        when(googleTokenVerifier.verify("token-doi-pasi")).thenReturn(new GoogleTokenVerifier.GoogleProfile(email, "Ana"));

        // Google stands in for the password, not for the code from the authenticator app
        post("/api/auth/google", "{\"credential\": \"token-doi-pasi\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.twoFactorRequired").value(true))
                .andExpect(jsonPath("$.twoFactorTicket").isNotEmpty())
                .andExpect(jsonPath("$.token").doesNotExist());
    }

    private ResultActions post(String url, String json) throws Exception {
        return mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(url)
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }
}
