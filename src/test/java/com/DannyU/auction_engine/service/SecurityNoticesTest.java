package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.User;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

// A new way into the account (passkey) or a change to two-factor authentication is emailed to the owner, after the commit
class SecurityNoticesTest {

    private final ApplicationEventPublisher publisher = mock(ApplicationEventPublisher.class);
    private final EmailService email = mock(EmailService.class);
    private final SecurityNotices notices = new SecurityNotices(publisher, email);

    @Test
    void aNewPasskeyIsEmailedToItsOwner() {
        when(email.link(anyString())).thenAnswer(call -> "https://site.test" + call.getArgument(0));

        notices.passkeyAdded(owner(), "Laptop birou");
        ArgumentCaptor<SecurityNotices.Notice> notice = ArgumentCaptor.forClass(SecurityNotices.Notice.class);
        verify(publisher).publishEvent(notice.capture());
        // nothing leaves before the listener runs, after the commit
        verify(email, never()).send(anyString(), anyString(), any());

        notices.send(notice.getValue());
        ArgumentCaptor<EmailLetter> letter = ArgumentCaptor.forClass(EmailLetter.class);
        verify(email).send(eq("ana@test.ro"), contains("Passkey nou"), letter.capture());
        assertThat(letter.getValue().text()).contains("Laptop birou").contains("schimba-ti parola");
    }

    @Test
    void turningTwoFactorOffIsEmailedToo() {
        notices.twoFactorChanged(owner(), false);
        ArgumentCaptor<SecurityNotices.Notice> notice = ArgumentCaptor.forClass(SecurityNotices.Notice.class);
        verify(publisher).publishEvent(notice.capture());
        assertThat(notice.getValue().email()).isEqualTo("ana@test.ro");
        assertThat(notice.getValue().subject()).contains("oprita");
    }

    private static User owner() {
        User user = new User();
        user.setUsername("ana");
        user.setEmail("ana@test.ro");
        return user;
    }
}
