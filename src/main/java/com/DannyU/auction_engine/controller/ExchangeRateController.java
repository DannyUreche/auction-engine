package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.Markets;
import com.DannyU.auction_engine.service.ExchangeRateService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
@RequestMapping("/api/fx")
@RequiredArgsConstructor
@Tag(name = "Curs valutar", description = "Cursurile pentru convertorul valutar: banci centrale (BNR, BNM, NBP, BCE) si, optional, banci comerciale.")
public class ExchangeRateController {

    private final ExchangeRateService exchangeRateService;

    public record Rates(List<ExchangeRateService.Source> sources, boolean banks, String banksAttribution, List<Markets.Market> countries) {
    }

    @Operation(summary = "Cursurile tuturor surselor (actualizate de server de cateva ori pe zi) si tarile disponibile")
    @GetMapping
    public Rates rates() {
        return new Rates(exchangeRateService.visible(), exchangeRateService.banksEnabled(), "https://allratestoday.com", Markets.ALL);
    }
}
