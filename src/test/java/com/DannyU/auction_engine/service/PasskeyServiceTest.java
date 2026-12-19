package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.repository.PasskeyRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

// Passkey sign-in options are public, so their open challenges are capped; a flood must not lock real sign-ins out
class PasskeyServiceTest {

    @Test
    void whenTheChallengesAreFullTheOldestGivesWay() {
        PasskeyService service = new PasskeyService(mock(PasskeyRepository.class), mock(UserRepository.class), mock(AuthService.class),
                mock(SecurityNotices.class), "https://auction-engine.onrender.com");
        for (int i = 0; i < PasskeyService.MAX_OPEN_CHALLENGES + 100; i++) {
            service.loginOptions();
        }
        assertThat(service.openChallenges()).isEqualTo(PasskeyService.MAX_OPEN_CHALLENGES);
        // the one asked just now is there
        assertThat(service.loginOptions().challengeId()).isNotBlank();
        assertThat(service.openChallenges()).isEqualTo(PasskeyService.MAX_OPEN_CHALLENGES);
    }
}
