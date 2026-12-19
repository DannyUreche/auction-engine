package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.LiveShow;
import com.DannyU.auction_engine.repository.LiveShowRepository;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

// The live video's signaling inboxes are kept in memory: they stay small whatever a peer sends
class LiveStreamServiceTest {

    @Test
    void anInboxKeepsOnlyTheNewestMessagesWithinItsSize() {
        LiveShowRepository shows = mock(LiveShowRepository.class);
        LiveShow show = mock(LiveShow.class);
        when(show.getSellerUsername()).thenReturn("ana");
        when(shows.findById(1)).thenReturn(Optional.of(show));
        LiveStreamService service = new LiveStreamService(shows, mock(ApplicationEventPublisher.class));

        service.start(1, "ana");
        String viewer = UUID.randomUUID().toString();
        service.join(1, viewer);
        String host = LiveStreamService.hostPeer(1);
        // the host hears about the viewer (a message without data)
        assertThat(service.inbox(1, host, "ana")).extracting(LiveStreamService.Signal::kind).containsExactly("join");
        // the host floods the viewer with the biggest messages allowed
        for (int i = 0; i < LiveStreamService.MAX_INBOX; i++) {
            service.signal(1, host, viewer, "ice", String.valueOf(i % 10).repeat(LiveStreamService.MAX_DATA), "ana");
        }
        service.signal(1, host, viewer, "offer", "ultimul", "ana");

        List<LiveStreamService.Signal> waiting = service.inbox(1, viewer, null);
        assertThat(waiting.stream().mapToInt(signal -> signal.data().length()).sum()).isLessThanOrEqualTo(LiveStreamService.MAX_INBOX_CHARS);
        assertThat(waiting).hasSizeLessThan(LiveStreamService.MAX_INBOX);
        assertThat(waiting.getLast().data()).isEqualTo("ultimul");
        // drained
        assertThat(service.inbox(1, viewer, null)).isEmpty();
    }
}
