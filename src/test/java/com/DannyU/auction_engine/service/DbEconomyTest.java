package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.UserRepository;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.contains;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

// The database's economy mode: when it starts and stops by itself, the admins' switch, the email and the allowance of
// heavy reads the whole site shares while it is on
class DbEconomyTest {

    private static final long T0 = LocalDateTime.of(2026, 12, 19, 12, 0).toEpochSecond(ZoneOffset.UTC) * 1000;
    private static final long MINUTE = 60_000;
    private static final long MB = 1_000_000;

    private final SearchCache cache = mock(SearchCache.class);
    private final ApplicationEventPublisher events = mock(ApplicationEventPublisher.class);
    private final EmailService email = mock(EmailService.class);
    private final AdminAccess admins = mock(AdminAccess.class);
    private final UserRepository users = mock(UserRepository.class);

    // 30 heavy reads a minute in production; 3 here
    private DbEconomy economy(boolean auto) {
        return new DbEconomy(mock(DbUsageService.class), cache, events, email, admins, users, auto, 8, 5000, 3);
    }

    @AfterEach
    void forgetTheRequest() {
        RequestContextHolder.resetRequestAttributes();
        SecurityContextHolder.clearContext();
    }

    @Test
    void theHourLimitIsEightTimesTheMonthsPace() {
        // December: 5000 MB / (31 days x 24 h) x 8
        assertThat(economy(true).hourLimitMb(T0)).isCloseTo(53.76, within(0.01));
    }

    @Test
    void itStartsWhenTheLastHourSentFarMoreThanTheMonthAllowsAndStopsOnceTheHourIsCalm() {
        DbEconomy economy = economy(true);
        economy.decide(T0, 0, 10);
        economy.decide(T0 + MINUTE, 40 * MB, 10);
        assertThat(economy.active()).isFalse();

        economy.decide(T0 + 2 * MINUTE, 60 * MB, 10);
        assertThat(economy.active()).isTrue();
        assertThat(economy.status().reason()).contains("60 MB").contains("54 MB");
        assertThat(economy.status().since()).isNotNull();
        verify(cache).stretch(true);
        verify(events).publishEvent(any(DbEconomy.Started.class));

        // nothing more is read, but the hour still holds the burst
        economy.decide(T0 + 30 * MINUTE, 60 * MB, 10);
        assertThat(economy.active()).isTrue();

        // an hour after the burst the last hour is calm again
        clearInvocations(cache);
        economy.decide(T0 + 63 * MINUTE, 61 * MB, 10);
        assertThat(economy.active()).isFalse();
        assertThat(economy.status().reason()).isNull();
        assertThat(economy.status().since()).isNull();
        verify(cache).stretch(false);
    }

    @Test
    void onceOnItStaysOnForAtLeastAQuarterOfAnHour() {
        DbEconomy economy = economy(true);
        economy.decide(T0, 0, 10);
        economy.decide(T0 + 59 * MINUTE, 60 * MB, 10);
        assertThat(economy.active()).isTrue();
        // what counted leaves the hour two minutes later: it doesn't flicker off
        economy.decide(T0 + 61 * MINUTE, 60 * MB, 10);
        assertThat(economy.status().lastHourMb()).isZero();
        assertThat(economy.active()).isTrue();
        economy.decide(T0 + 75 * MINUTE, 60 * MB, 10);
        assertThat(economy.active()).isFalse();
    }

    @Test
    void ninetyPercentOfTheMonthsTransferKeepsItOnUntilTheMonthIsOver() {
        DbEconomy economy = economy(true);
        economy.decide(T0, 0, 91);
        assertThat(economy.active()).isTrue();
        assertThat(economy.status().reason()).contains("91%");
        economy.decide(T0 + 120 * MINUTE, 0, 92);
        assertThat(economy.active()).isTrue();
        // a new month starts from zero
        economy.decide(T0 + 140 * MINUTE, 0, 1);
        assertThat(economy.active()).isFalse();
    }

    @Test
    void aStartIsEmailedAtMostEverySixHours() {
        DbEconomy economy = economy(true);
        economy.decide(T0, 0, 95);
        economy.decide(T0 + 20 * MINUTE, 0, 1);
        assertThat(economy.active()).isFalse();
        economy.decide(T0 + 40 * MINUTE, 0, 95);
        assertThat(economy.active()).isTrue();
        verify(events, times(1)).publishEvent(any(DbEconomy.Started.class));

        economy.decide(T0 + 60 * MINUTE, 0, 1);
        economy.decide(T0 + 7 * 60 * MINUTE, 0, 95);
        verify(events, times(2)).publishEvent(any(DbEconomy.Started.class));
    }

    @Test
    void theAdminsSwitchWinsOverTheAutomaticDecision() {
        DbEconomy economy = economy(true);
        economy.setMode(DbEconomy.Mode.ON);
        assertThat(economy.active()).isTrue();
        assertThat(economy.status().reason()).isEqualTo("Pornit de un administrator.");
        verify(cache).stretch(true);

        economy.setMode(DbEconomy.Mode.OFF);
        economy.decide(T0, 0, 95);
        assertThat(economy.active()).isFalse();
        assertThat(economy.status().mode()).isEqualTo(DbEconomy.Mode.OFF);
        assertThat(economy.status().reason()).isEqualTo("Oprit de un administrator.");
        // switched off by hand: nobody needs an email about it
        verify(events, never()).publishEvent(any(DbEconomy.Started.class));

        // back to automatic: the automatic decision was there all along
        economy.setMode(DbEconomy.Mode.AUTO);
        assertThat(economy.active()).isTrue();
        assertThat(economy.status().reason()).contains("95%");
    }

    @Test
    void withTheAutomaticModeOffItStartsOnlyByHand() {
        DbEconomy economy = economy(false);
        economy.decide(T0, 0, 99);
        economy.decide(T0 + MINUTE, 500 * MB, 99);
        assertThat(economy.active()).isFalse();
        verify(events, never()).publishEvent(any(DbEconomy.Started.class));
    }

    @Test
    void heavyReadsThroughCloudflareShareASmallAllowanceWhileItIsOn() {
        DbEconomy economy = economy(true);
        MockHttpServletRequest visitor = new MockHttpServletRequest();
        visitor.addHeader("CF-Connecting-IP", "203.0.113.7");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(visitor));

        // off: never limited
        for (int i = 0; i < 10; i++) {
            economy.heavyRead();
        }

        economy.setMode(DbEconomy.Mode.ON);
        for (int i = 0; i < 3; i++) {
            economy.heavyRead();
        }
        assertThatThrownBy(economy::heavyRead).isInstanceOf(DbEconomy.Busy.class).hasMessageContaining("peste un minut");
        assertThat(economy.status().refused()).isEqualTo(1);

        // admins are never limited
        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken("sef", null,
                List.of(new SimpleGrantedAuthority("ROLE_ADMIN"))));
        economy.heavyRead();
        SecurityContextHolder.clearContext();

        // requests that didn't come through Cloudflare (local, CI, the load test) aren't counted, nor background work
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(new MockHttpServletRequest()));
        for (int i = 0; i < 10; i++) {
            economy.heavyRead();
        }
        RequestContextHolder.resetRequestAttributes();
        economy.heavyRead();
    }

    @Test
    void theAllowanceRefillsDuringTheMinute() {
        DbEconomy economy = economy(true);
        economy.setMode(DbEconomy.Mode.ON);
        long start = System.currentTimeMillis() + 1000;
        for (int i = 0; i < 3; i++) {
            assertThat(economy.take(start)).isTrue();
        }
        assertThat(economy.take(start)).isFalse();
        // 3 a minute = one every 20 s
        assertThat(economy.take(start + 20_000)).isTrue();
        assertThat(economy.take(start + 20_000)).isFalse();
        // a clock set back takes nothing away and gives nothing
        assertThat(economy.take(start - 60_000)).isFalse();
        // never more than a minute's worth at once
        for (int i = 0; i < 3; i++) {
            assertThat(economy.take(start + 10 * MINUTE)).isTrue();
        }
        assertThat(economy.take(start + 10 * MINUTE)).isFalse();
    }

    @Test
    void theStartEmailGoesToEveryAdmin() {
        User admin = new User();
        admin.setUsername("sef");
        admin.setEmail("sef@test.ro");
        when(admins.usernames()).thenReturn(Set.of("sef"));
        when(users.findByUsername("sef")).thenReturn(Optional.of(admin));
        when(email.link(anyString())).thenAnswer(call -> "https://site.test" + call.getArgument(0));

        economy(true).onStarted(new DbEconomy.Started("In ultima ora baza de date a trimis 80 MB."));
        ArgumentCaptor<EmailLetter> letter = ArgumentCaptor.forClass(EmailLetter.class);
        verify(email).send(eq("sef@test.ro"), contains("Mod economic"), letter.capture());
        assertThat(letter.getValue().text()).contains("80 MB").contains("cereri pe minut").contains("https://site.test/admin?tab=db");
    }
}
