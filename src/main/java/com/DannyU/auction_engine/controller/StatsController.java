package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.dto.AdminDtos;
import com.DannyU.auction_engine.service.AdminService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;

// Cifrele afisate pe pagina principala (publice, fara date personale)
@io.swagger.v3.oas.annotations.tags.Tag(name = "Statistici", description = "Cifre publice: contoarele de pe prima pagina si \"Piata in cifre\".")
@RestController
@RequiredArgsConstructor
public class StatsController {

    private final AdminService adminService;
    private final com.DannyU.auction_engine.service.MarketStatsService marketStatsService;
    private final com.DannyU.auction_engine.service.AuctionEventService auctionEventService;

    // online = browser tabs connected to the live updates right now (one SSE stream per tab)
    public record PublicStats(long users, long activeItems, long bids, long soldItems, BigDecimal soldValue, int online) {
    }

    // Every visit asks for these counters and every open tab asks again after a live bid, so the six COUNT/SUM
    // queries are shared for 30 s, and the tabs asking at the same moment wait for one read; "online" is always live
    private static final long CACHE_MILLIS = 30_000;
    private volatile AdminDtos.Stats cached;
    private volatile long cachedAt;

    @io.swagger.v3.oas.annotations.Operation(summary = "Contoarele de pe prima pagina")
    @GetMapping("/api/stats")
    public PublicStats stats() {
        AdminDtos.Stats stats = cached;
        if (stats == null || System.currentTimeMillis() - cachedAt > CACHE_MILLIS) {
            synchronized (this) {
                stats = cached;
                if (stats == null || System.currentTimeMillis() - cachedAt > CACHE_MILLIS) {
                    stats = adminService.stats();
                    cached = stats;
                    cachedAt = System.currentTimeMillis();
                }
            }
        }
        return new PublicStats(stats.users(), stats.activeItems(), stats.bids(), stats.soldItems(), stats.soldValue(),
                auctionEventService.connectedClients());
    }

    // "Piata in cifre": sales per category, weekly trend, most contested auctions, bids per weekday and hour
    @io.swagger.v3.oas.annotations.Operation(summary = "Piata in cifre: categorii, tendinte, cele mai disputate licitatii, ore de varf")
    @GetMapping("/api/market")
    public com.DannyU.auction_engine.service.MarketStatsService.Market market() {
        return marketStatsService.market();
    }
}
