package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.SavedAlert;
import com.DannyU.auction_engine.service.AlertService;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

// The logged-in user's saved searches ("alerts")
@io.swagger.v3.oas.annotations.tags.Tag(name = "Alerte", description = "Cautari salvate: toate filtrele cautarii, cu nume; optional o notificare cand apare o licitatie potrivita.")
@RestController
@RequestMapping("/api/alerts")
@RequiredArgsConstructor
public class AlertController {

    private final AlertService alertService;

    // filters: the parameters of the search page (q, cat, sub, a.<key>, a.<key>.min/.max, type, county, min, max, cur, sort)
    public record SaveRequest(@Schema(example = "Telefoane sub 2000 lei") @Size(max = 80, message = "Numele poate avea maxim 80 de caractere!") String name,
                              @Schema(example = "{\"q\": \"iphone\", \"cat\": \"ELECTRONICE\", \"max\": \"2000\", \"type\": \"buy\"}") Map<String, String> filters,
                              @Schema(example = "true") Boolean notifications) {
    }

    public record UpdateRequest(@Schema(example = "Telefoane ieftine") @Size(max = 80, message = "Numele poate avea maxim 80 de caractere!") String name,
                                @Schema(example = "false") Boolean notifications) {
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Cautarile mele salvate (cu numarul de licitatii gasite acum)")
    @GetMapping
    public List<AlertService.SavedSearch> list(Authentication authentication) {
        return alertService.list(authentication.getName());
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Salveaza cautarea")
    @PostMapping
    public SavedAlert create(@Valid @RequestBody SaveRequest request, Authentication authentication) {
        return alertService.create(authentication.getName(), request.name(), request.filters(), request.notifications());
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Redenumeste o cautare salvata sau porneste/opreste notificarile ei")
    @PutMapping("/{id}")
    public SavedAlert update(@PathVariable Integer id, @Valid @RequestBody UpdateRequest request, Authentication authentication) {
        return alertService.update(id, authentication.getName(), request.name(), request.notifications());
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Sterge o cautare salvata")
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable Integer id, Authentication authentication) {
        alertService.delete(id, authentication.getName());
        return ResponseEntity.noContent().build();
    }
}
