package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.LiveCommentRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.repository.WatchedItemRepository;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.withSettings;

// The presence endpoint is public and every random tab id takes memory: the tabs of all listings together are capped,
// and tabs that stopped asking are dropped even on listings nobody opens again
class LiveRoomServiceTest {

    @Test
    void madeUpTabsCantFillTheMemory() {
        // stub only: 20000 recorded calls (each with its stack trace) made the test take 40 s
        JdbcTemplate jdbc = mock(JdbcTemplate.class, withSettings().stubOnly());
        doReturn(List.of("vanzator")).when(jdbc).query(anyString(), any(RowMapper.class), any(Object.class));
        LiveRoomService room = new LiveRoomService(mock(ItemRepository.class), mock(UserRepository.class),
                mock(LiveCommentRepository.class), mock(ApplicationEventPublisher.class), mock(EntityManager.class), jdbc,
                mock(WatchedItemRepository.class), mock(InterestService.class));
        long[] now = {1_000_000};
        room.clock = () -> now[0];

        // 300 made-up tabs on more listings than the whole ceiling holds
        int listings = LiveRoomService.MAX_TABS_TOTAL / LiveRoomService.MAX_TABS_PER_ITEM + 5;
        for (int item = 1; item <= listings; item++) {
            for (int tab = 0; tab < LiveRoomService.MAX_TABS_PER_ITEM; tab++) {
                room.heartbeat(item, "tab-" + item + "-" + tab, null);
            }
        }
        assertEquals(LiveRoomService.MAX_TABS_TOTAL, room.openTabs());

        // a tab that leaves makes room for one more
        room.leave(1, "tab-1-0");
        assertEquals(300, room.heartbeat(1, "nou", null));
        assertEquals(LiveRoomService.MAX_TABS_TOTAL, room.openTabs());

        // once they stop asking, the clean-up frees everything, and a real visitor is counted again
        now[0] += LiveRoomService.PRESENCE_TTL_MS + 1;
        room.forgetClosedTabs();
        assertEquals(0, room.openTabs());
        assertEquals(1, room.heartbeat(listings, "vizitator", null));
    }
}
