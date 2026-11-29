package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.AuditEntry;
import com.DannyU.auction_engine.service.AuditService;
import com.DannyU.auction_engine.service.CampaignService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;

// Seasonal discount campaigns: public calendar and deals, sellers enroll their items, admins add or remove campaigns
@Tag(name = "Campanii", description = "Reduceri programate de sezon (Black Friday, Craciun, Paste...) aplicate pretului „Cumpara acum”.")
@RestController
@RequiredArgsConstructor
public class CampaignController {

    private final CampaignService campaignService;
    private final AuditService auditService;

    public record EnrollRequest(@Schema(example = "20", description = "Reducerea in procente (5 - maximul campaniei)") Integer discountPercent) {
    }

    public record CampaignRequest(
            @Schema(example = "Reduceri de vara") String name,
            @Schema(example = "CUSTOM", description = "VALENTINE, WOMEN_DAY, EASTER, CHILDREN_DAY, BACK_TO_SCHOOL, BLACK_FRIDAY, CHRISTMAS sau CUSTOM") String theme,
            @Schema(example = "O saptamana cu preturi mai mici la articolele de vara.") String description,
            @Schema(example = "2027-07-01T00:00:00", description = "UTC") LocalDateTime startsAt,
            @Schema(example = "2027-07-07T23:59:59", description = "UTC") LocalDateTime endsAt,
            @Schema(example = "40") Integer maxDiscount) {
    }

    @Operation(summary = "Campaniile in desfasurare, urmatoare (12 luni) si recente")
    @GetMapping("/api/campaigns")
    public List<CampaignService.Campaign> campaigns() {
        return campaignService.campaigns();
    }

    @Operation(summary = "Reducerile active acum, pe obiecte")
    @GetMapping("/api/campaigns/deals")
    public List<CampaignService.Deal> deals() {
        return campaignService.deals();
    }

    @Operation(summary = "O campanie cu obiectele inscrise")
    @GetMapping("/api/campaigns/{slug}")
    public CampaignService.CampaignPage campaign(@PathVariable String slug) {
        return campaignService.bySlug(slug);
    }

    @Operation(summary = "Campaniile in care vanzatorul isi poate inscrie obiectul")
    @GetMapping("/api/campaigns/item/{itemId}")
    public CampaignService.SellerOptions options(@PathVariable Integer itemId, Authentication authentication) {
        return campaignService.options(authentication.getName(), itemId);
    }

    @Operation(summary = "Inscrie obiectul in campanie cu o reducere (sau schimba reducerea)")
    @PutMapping("/api/campaigns/{id}/items/{itemId}")
    public CampaignService.Enrollment enroll(@PathVariable Integer id, @PathVariable Integer itemId, @RequestBody EnrollRequest body,
                                             Authentication authentication) {
        return campaignService.enroll(authentication.getName(), id, itemId, body.discountPercent());
    }

    @Operation(summary = "Scoate obiectul din campanie (pretul initial revine)")
    @DeleteMapping("/api/campaigns/{id}/items/{itemId}")
    public ResponseEntity<Void> leave(@PathVariable Integer id, @PathVariable Integer itemId, Authentication authentication) {
        campaignService.leave(authentication.getName(), id, itemId);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "Campanie noua (administrator)")
    @PostMapping("/api/admin/campaigns")
    public CampaignService.Campaign create(@RequestBody CampaignRequest body, Authentication authentication) {
        CampaignService.Campaign campaign = campaignService.create(body.name(), body.theme(), body.description(), body.startsAt(), body.endsAt(),
                body.maxDiscount());
        auditService.record(authentication.getName(), AuditEntry.Action.CREATE_CAMPAIGN, "CAMPAIGN", campaign.id(), campaign.name(), null);
        return campaign;
    }

    @Operation(summary = "Sterge o campanie (preturile reduse revin)")
    @DeleteMapping("/api/admin/campaigns/{id}")
    public ResponseEntity<Void> delete(@PathVariable Integer id, Authentication authentication) {
        String name = campaignService.delete(id);
        auditService.record(authentication.getName(), AuditEntry.Action.DELETE_CAMPAIGN, "CAMPAIGN", id, name, null);
        return ResponseEntity.noContent().build();
    }
}
