package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.service.TaxonomyService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Arrays;
import java.util.List;

// Lista categoriilor, folosita de interfata (filtre si formularul "Vinde un obiect"). Publica.
@io.swagger.v3.oas.annotations.tags.Tag(name = "Categorii", description = "Categoriile principale si arborele lor de grupe si subcategorii.")
@RestController
@RequestMapping("/api/categories")
@RequiredArgsConstructor
public class CategoryController {

    private final TaxonomyService taxonomyService;
    private final com.DannyU.auction_engine.service.AttributeService attributeService;

    @io.swagger.v3.oas.annotations.Operation(summary = "Toate categoriile")
    @GetMapping
    public List<CategoryDto> categories() {
        return Arrays.stream(Category.values())
                .map(c -> new CategoryDto(c.name(), c.getLabel(), c.getIcon()))
                .toList();
    }

    // Category -> groups -> subcategories (ids for the sell form, slugs for the search filter "sub")
    @io.swagger.v3.oas.annotations.Operation(summary = "Arborele categoriilor: grupe si subcategorii")
    @GetMapping("/tree")
    public List<TaxonomyService.CategoryNode> tree() {
        return taxonomyService.tree();
    }

    // The characteristics of a group or subcategory (its group's too): fields of the sell form and search filters
    @io.swagger.v3.oas.annotations.Operation(summary = "Caracteristicile unei grupe sau subcategorii")
    @GetMapping("/attributes")
    public List<com.DannyU.auction_engine.service.AttributeService.AttributeDto> attributes(@org.springframework.web.bind.annotation.RequestParam String sub) {
        return attributeService.describe(sub);
    }

    public record CategoryDto(String code, String label, String icon) {
    }
}
