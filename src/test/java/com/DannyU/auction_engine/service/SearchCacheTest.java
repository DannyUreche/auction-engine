package com.DannyU.auction_engine.service;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

// The answers of /api/items/search kept in memory: emptied by any listing change, with the last one served when the
// economy mode refuses a new read
class SearchCacheTest {

    @Test
    void aRefusedReadGetsTheLastAnswerInsteadOfAnError() {
        SearchCache cache = new SearchCache(120, 40);
        Map<String, String> home = Map.of("size", "50");
        assertThat(cache.get(home, () -> page(7)).total()).isEqualTo(7);

        // a bid empties the cache, then the economy mode refuses the new read: the list of a moment ago
        SearchCache.listingsChanged();
        assertThat(cache.get(home, SearchCacheTest::refused).total()).isEqualTo(7);

        // a search nobody made before has nothing to fall back on
        assertThatThrownBy(() -> cache.get(Map.of("q", "ceas"), SearchCacheTest::refused)).isInstanceOf(DbEconomy.Busy.class);

        // once a read is allowed again the new answer comes
        assertThat(cache.get(home, () -> page(8)).total()).isEqualTo(8);
    }

    private static ItemSearchService.Page refused() {
        throw new DbEconomy.Busy("prea multe cautari");
    }

    private static ItemSearchService.Page page(long total) {
        return new ItemSearchService.Page(List.of(), total, 0, 50, 0, Map.of(), total, Map.of(), Map.of(), null, false);
    }
}
