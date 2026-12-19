package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.Bid;
import com.DannyU.auction_engine.repository.BidRepository;
import com.DannyU.auction_engine.service.BidService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.List;

@io.swagger.v3.oas.annotations.tags.Tag(name = "Oferte", description = "Ofertele (licitarea propriu-zisa) si istoricul lor.")
@RestController
@RequestMapping("/api/bids")
@RequiredArgsConstructor
public class BidController {

    private final BidService bidService;
    private final BidRepository bidRepository;
    private final com.DannyU.auction_engine.service.BidChainService bidChainService;
    private final com.DannyU.auction_engine.service.RecentBidsService recentBidsService;
    private final com.DannyU.auction_engine.service.AccountLimits accountLimits;
    private final com.DannyU.auction_engine.service.DbEconomy dbEconomy;

    @io.swagger.v3.oas.annotations.Operation(summary = "Plaseaza o oferta")
    @PostMapping
    public Bid placeBid(@Valid @RequestBody BidRequest request, Authentication authentication) {
        // every bid stores a row and notifies two people: far above a real bidder, even in a live show
        accountLimits.check("bid", authentication.getName(), 600, 3000,
                "Ai plasat foarte multe oferte in ultima vreme. Incearca din nou mai tarziu.");
        // authentication.getName() returneaza exact username-ul extras din token-ul JWT
        return bidService.placeBid(request.getItemId(), authentication.getName(), request.getAmount());
    }

    @Data
    public static class BidRequest {
        @NotNull(message = "Id-ul obiectului este obligatoriu!")
        @io.swagger.v3.oas.annotations.media.Schema(example = "12")
        private Integer itemId;

        @NotNull(message = "Suma oferita este obligatorie!")
        @Positive(message = "Suma oferita trebuie sa fie mai mare decat 0!")
        @Digits(integer = 8, fraction = 2, message = "Suma poate avea maxim 8 cifre si 2 zecimale!")
        @io.swagger.v3.oas.annotations.media.Schema(example = "105.00", description = "cel putin minimumBid al obiectului")
        private BigDecimal amount;
    }

    // Ofertele utilizatorului logat
    // The latest bids on the whole site (public, like the bid history); limit 1-40, default 8
    @io.swagger.v3.oas.annotations.Operation(summary = "Ultimele oferte de pe site (implicit 8, maxim 40)")
    @GetMapping("/recent")
    public List<com.DannyU.auction_engine.service.RecentBidsService.RecentBid> getRecentBids(@RequestParam(defaultValue = "8") int limit) {
        return recentBidsService.latest(limit);
    }

    // Public: anyone can check that the bid history of an item was not changed
    @io.swagger.v3.oas.annotations.Operation(summary = "Verifica lantul criptografic al ofertelor unui obiect")
    @GetMapping("/{itemId}/verify")
    public com.DannyU.auction_engine.service.BidChainService.Verification verify(@PathVariable Integer itemId) {
        dbEconomy.heavyRead();
        return bidChainService.verify(itemId);
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Ofertele mele")
    @GetMapping("/my")
    public List<Bid> getMyBids(Authentication authentication) {
        return bidService.getBidsForUser(authentication.getName());
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Istoricul ofertelor unui obiect")
    @GetMapping("/{itemId}")
    public List<BidService.HistoryBid> getItemBids(@PathVariable Integer itemId) {
        // not limited by the economy mode: the item page loads it together with the listing and would fail whole
        return bidService.historyOf(itemId);
    }
}