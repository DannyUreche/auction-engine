package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.EmailLetter;
import com.DannyU.auction_engine.service.EmailService;
import com.DannyU.auction_engine.service.Totp;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Logging in with the email address: with the password, or with a one-time code sent to that address
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class EmailLoginApiTest {

    private static final String SENT = "Daca exista un cont cu acest email, ti-am trimis un cod de 6 cifre (valabil 10 minute).";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private PasswordEncoder passwordEncoder;
    @MockitoSpyBean
    private EmailService emailService;

    @Test
    void thePasswordLoginAcceptsTheEmailAddress() throws Exception {
        User user = user(false);
        post("/api/auth/login", "{\"username\": \"" + user.getEmail().toUpperCase() + "\", \"password\": \"parola123\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty());
        post("/api/auth/login", "{\"username\": \"" + user.getEmail() + "\", \"password\": \"gresita\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.eroare").value("Username, email sau parola incorecta!"));
    }

    @Test
    void aCodeFromTheInboxLogsInOnce() throws Exception {
        doReturn(true).when(emailService).isConfigured();
        mockMvc.perform(get("/api/auth/email-code/config")).andExpect(jsonPath("$.enabled").value(true));
        User user = user(false);

        post("/api/auth/email-code", "{\"email\": \"" + user.getEmail().toUpperCase() + "\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mesaj").value(SENT));
        String code = sentCode(user);

        post("/api/auth/email-code/verify", "{\"email\": \"" + user.getEmail() + "\", \"code\": \"" + wrong(code) + "\"}")
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.eroare").value("Codul nu este corect sau a expirat!"));
        post("/api/auth/email-code/verify", "{\"email\": \"" + user.getEmail() + "\", \"code\": \"" + code + "\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").isNotEmpty());
        // the same code can't be used again
        post("/api/auth/email-code/verify", "{\"email\": \"" + user.getEmail() + "\", \"code\": \"" + code + "\"}")
                .andExpect(status().isBadRequest());
    }

    @Test
    void unknownAddressesGetTheSameAnswerAndNoEmail() throws Exception {
        doReturn(true).when(emailService).isConfigured();
        post("/api/auth/email-code", "{\"email\": \"nimeni_" + UUID.randomUUID().toString().substring(0, 6) + "@test.ro\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mesaj").value(SENT));
        verify(emailService, never()).send(anyString(), anyString(), any(EmailLetter.class));
    }

    @Test
    void twoFactorStillAsksForTheAppCode() throws Exception {
        doReturn(true).when(emailService).isConfigured();
        User user = user(true);
        post("/api/auth/email-code", "{\"email\": \"" + user.getEmail() + "\"}").andExpect(status().isOk());
        post("/api/auth/email-code/verify", "{\"email\": \"" + user.getEmail() + "\", \"code\": \"" + sentCode(user) + "\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.token").doesNotExist())
                .andExpect(jsonPath("$.twoFactorRequired").value(true))
                .andExpect(jsonPath("$.twoFactorTicket").isNotEmpty());
    }

    @Test
    void fiveWrongCodesLockTheAccount() throws Exception {
        doReturn(true).when(emailService).isConfigured();
        User user = user(false);
        post("/api/auth/email-code", "{\"email\": \"" + user.getEmail() + "\"}").andExpect(status().isOk());
        String code = sentCode(user);
        for (int i = 0; i < 5; i++) {
            post("/api/auth/email-code/verify", "{\"email\": \"" + user.getEmail() + "\", \"code\": \"" + wrong(code) + "\"}")
                    .andExpect(status().isBadRequest());
        }
        post("/api/auth/email-code/verify", "{\"email\": \"" + user.getEmail() + "\", \"code\": \"" + code + "\"}")
                .andExpect(status().isTooManyRequests());
    }

    @Test
    void withoutOutgoingEmailTheOptionIsOff() throws Exception {
        mockMvc.perform(get("/api/auth/email-code/config")).andExpect(jsonPath("$.enabled").value(false));
        post("/api/auth/email-code", "{\"email\": \"cineva@test.ro\"}").andExpect(status().isBadRequest());
    }

    // ---------- Helpers ----------

    private User user(boolean twoFactor) {
        User user = new User();
        user.setUsername("mail_" + UUID.randomUUID().toString().substring(0, 8));
        user.setEmail(user.getUsername() + "@Test.ro");
        user.setPassword(passwordEncoder.encode("parola123"));
        if (twoFactor) {
            user.setTwoFactorSecret(Totp.newSecret());
            user.setTwoFactorEnabled(true);
        }
        return userRepository.save(user);
    }

    // The code is the only 6-digit number in the email
    private String sentCode(User user) {
        ArgumentCaptor<EmailLetter> text = ArgumentCaptor.forClass(EmailLetter.class);
        verify(emailService).send(eq(user.getEmail()), anyString(), text.capture());
        Matcher matcher = Pattern.compile("\\b(\\d{6})\\b").matcher(text.getValue().text());
        org.assertj.core.api.Assertions.assertThat(matcher.find()).isTrue();
        return matcher.group(1);
    }

    private static String wrong(String code) {
        return code.equals("000000") ? "111111" : "000000";
    }

    private ResultActions post(String url, String json) throws Exception {
        return mockMvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(url)
                .header("X-Forwarded-For", "10.9." + (int) (Math.random() * 250) + "." + (int) (Math.random() * 250))
                .contentType(MediaType.APPLICATION_JSON).content(json));
    }
}
