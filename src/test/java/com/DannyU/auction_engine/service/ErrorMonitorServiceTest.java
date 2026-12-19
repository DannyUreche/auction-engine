package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.AppError;
import com.DannyU.auction_engine.repository.AppErrorRepository;
import org.junit.jupiter.api.Test;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

// Browser error reports are public: limited per address and, since addresses are cheap, for the whole site too
class ErrorMonitorServiceTest {

    @Test
    void reportsFromEverChangingAddressesStopAtTheSiteWideCap() {
        AppErrorRepository repository = mock(AppErrorRepository.class);
        ErrorMonitorService monitor = new ErrorMonitorService(repository);

        for (int i = 0; i < ErrorMonitorService.CLIENT_REPORTS_PER_HOUR_TOTAL + 50; i++) {
            monitor.recordClientError("TypeError " + i, "TypeError\n at App.jsx:" + i, "/", null, "Chrome", "2001:db8::" + Integer.toHexString(i));
        }
        verify(repository, times(ErrorMonitorService.CLIENT_REPORTS_PER_HOUR_TOTAL)).save(any(AppError.class));
    }
}
