package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.service.InterestService;
import com.DannyU.auction_engine.service.RecommendationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

// The personal "Pentru tine" feed and the view history it learns from
@Tag(name = "Urmarite si recomandari", description = "Obiectele urmarite si recomandarile personale.")
@RestController
@RequestMapping("/api/feed")
@RequiredArgsConstructor
public class FeedController {

    private final RecommendationService recommendationService;
    private final InterestService interestService;

    @Operation(summary = "Licitatiile recomandate pentru tine, cu motivul fiecareia si interesele detectate")
    @GetMapping
    public RecommendationService.Feed feed(@RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "12") int size,
                                           Authentication authentication) {
        return recommendationService.feed(authentication.getName(), Math.max(0, page), Math.min(Math.max(1, size), 48));
    }

    @Operation(summary = "Sterge istoricul de vizualizari folosit pentru recomandari")
    @DeleteMapping("/history")
    public Map<String, Integer> clearHistory(Authentication authentication) {
        return Map.of("sterse", interestService.clear(authentication.getName()));
    }
}
