package com.DannyU.auction_engine.entity;

// The main categories, the sections of a general marketplace (owner's choice, 2026-12-03; V52 moved the older nine into these).
// Left out on purpose: jobs and services (nothing to auction) and personal ads. The database stores the constant's
// name (e.g. "TELEFOANE_GADGETURI", max 30 characters). The groups and subcategories under each live in Taxonomy.
public enum Category {
    TRANSPORT("Transport", "🚗"),
    IMOBILIARE("Imobiliare", "🏠"),
    TELEFOANE_GADGETURI("Telefoane si gadgeturi", "📱"),
    CALCULATOARE_BIROTICA("Calculatoare si birotica", "💻"),
    CONSTRUCTII_REPARATII("Constructii si reparatii", "🔨"),
    IMBRACAMINTE_INCALTAMINTE("Imbracaminte si incaltaminte", "👕"),
    MOBILA_INTERIOR("Mobila si interior", "🛋"),
    AUDIO_VIDEO_FOTO("Audio-Video-Foto", "🎧"),
    AGRICULTURA("Agricultura", "🌾"),
    ANIMALE_PLANTE("Animale de companie si plante", "🐾"),
    SPORT_SANATATE("Sport si sanatate", "⚽"),
    FRUMUSETE_INGRIJIRE("Frumusete si ingrijire", "💄"),
    TURISM_DIVERTISMENT("Turism, recreatie si divertisment", "🎨"),
    BUSINESS("Business", "💼"),
    INSTRUMENTE_MUZICALE("Instrumente muzicale", "🎸"),
    TEHNICA_UZ_CASNIC("Tehnica de uz casnic", "🧺"),
    SARBATORI("Totul pentru sarbatori", "🎁"),
    LUMEA_COPIILOR("Lumea copiilor", "🧸"),
    CASA_OFICIU("Totul pentru casa si oficiu", "📎"),
    DIVERSE("Diverse", "📦");

    private final String label;
    private final String icon;

    Category(String label, String icon) {
        this.label = label;
        this.icon = icon;
    }

    public String getLabel() {
        return label;
    }

    public String getIcon() {
        return icon;
    }
}
