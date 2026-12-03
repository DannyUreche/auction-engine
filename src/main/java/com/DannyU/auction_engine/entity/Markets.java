package com.DannyU.auction_engine.entity;

import java.util.List;
import java.util.Optional;

// The countries a user can pick (registration, account settings) with their currency and the interface language
// suggested for them. Frontend copy: frontend/src/markets.js (keep both in sync). Names in Romanian without diacritics.
public final class Markets {

    public record Market(String code, String name, String currency, String language) {
    }

    public static final List<Market> ALL = List.of(
            new Market("RO", "Romania", "RON", "ro"),
            new Market("MD", "Republica Moldova", "MDL", "ro"),
            new Market("PL", "Polonia", "PLN", "en"),
            new Market("HU", "Ungaria", "HUF", "en"),
            new Market("CZ", "Cehia", "CZK", "en"),
            new Market("BG", "Bulgaria", "EUR", "en"),
            new Market("UA", "Ucraina", "UAH", "en"),
            new Market("RS", "Serbia", "RSD", "en"),
            new Market("DE", "Germania", "EUR", "en"),
            new Market("AT", "Austria", "EUR", "en"),
            new Market("FR", "Franta", "EUR", "en"),
            new Market("IT", "Italia", "EUR", "en"),
            new Market("ES", "Spania", "EUR", "en"),
            new Market("PT", "Portugalia", "EUR", "en"),
            new Market("NL", "Olanda", "EUR", "en"),
            new Market("BE", "Belgia", "EUR", "en"),
            new Market("IE", "Irlanda", "EUR", "en"),
            new Market("GR", "Grecia", "EUR", "en"),
            new Market("HR", "Croatia", "EUR", "en"),
            new Market("GB", "Marea Britanie", "GBP", "en"),
            new Market("CH", "Elvetia", "CHF", "en"),
            new Market("SE", "Suedia", "SEK", "en"),
            new Market("DK", "Danemarca", "DKK", "en"),
            new Market("NO", "Norvegia", "NOK", "en"),
            new Market("US", "Statele Unite", "USD", "en"));

    public static final List<String> LANGUAGES = List.of("ro", "en");

    private Markets() {
    }

    public static Optional<Market> find(String code) {
        return code == null ? Optional.empty() : ALL.stream().filter(m -> m.code().equalsIgnoreCase(code.trim())).findFirst();
    }

    public static Market of(String code) {
        return find(code).orElse(ALL.getFirst());
    }
}
