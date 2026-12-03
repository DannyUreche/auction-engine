package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Category;

// The category of a demo listing from what its picture shows (the demo catalogs were written for the older nine
// categories; V52 moved real listings the same way)
final class DemoCategories {

    private DemoCategories() {
    }

    static Category byShape(DemoImagePainter.Shape shape, Category fallback) {
        return switch (shape) {
            case PHONE -> Category.TELEFOANE_GADGETURI;
            case LAPTOP, MONITOR -> Category.CALCULATOARE_BIROTICA;
            case HEADPHONES, SPEAKER, CAMERA, GAMEPAD, DRONE -> Category.AUDIO_VIDEO_FOTO;
            case WATCH, RING, NECKLACE, SHIRT, SHOE, BAG, GLASSES -> Category.IMBRACAMINTE_INCALTAMINTE;
            case PAINTING, COIN, BOOK, VINYL, TELESCOPE -> Category.TURISM_DIVERTISMENT;
            case VASE, CHAIR, LAMP -> Category.MOBILA_INTERIOR;
            case PLANT -> Category.ANIMALE_PLANTE;
            case BIKE, BALL, DUMBBELL, RACKET, SCOOTER, TENT, SNOWBOARD -> Category.SPORT_SANATATE;
            case GUITAR, PIANO -> Category.INSTRUMENTE_MUZICALE;
            case CAR, MOTO -> Category.TRANSPORT;
            case TEDDY -> Category.LUMEA_COPIILOR;
            case BOX -> fallback;
        };
    }
}
