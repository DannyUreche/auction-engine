package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.service.DemoImagePainter.Shape;

import java.util.ArrayList;
import java.util.List;
import java.util.Random;

// A large demo catalog (hundreds or thousands of listings) to exercise search and the recommendations. Listings are
// built from product families: a family has its own words ("hanorac sport", "colanti de alergare"...), brands,
// shape, colours and price range, so similar products share words across categories (sport clothing exists both in
// Moda and in Sport) and the feed has something to learn from. Same seed = same catalog.
final class DemoBulkCatalog {

    record Family(String key, Category category, Shape shape, int[] colors, int minPrice, int maxPrice, String[] names, String[] brands) {
    }

    private static final String[] SIZES = {"S", "M", "L", "XL"};
    private static final String[] SHOE_SIZES = {"39", "40", "41", "42", "43", "44"};
    private static final String[] COLORS = {"negru", "albastru", "gri", "rosu", "alb", "verde", "bleumarin"};
    private static final String[] CONDITION = {"ca nou", "purtat de cateva ori", "sigilat, cu eticheta", "in stare foarte buna", "folosit, fara defecte"};

    static final List<Family> FAMILIES = List.of(
            // ---------- Sport clothing (Moda and Sport share the words)
            new Family("sport-clothes", Category.IMBRACAMINTE_INCALTAMINTE, Shape.SHIRT, new int[]{0x1e40af, 0x111827, 0xdc2626}, 60, 450,
                    new String[]{"Hanorac sport %s", "Colanti de alergare %s", "Tricou sport tehnic %s", "Pantaloni de trening %s",
                            "Bluza sport cu fermoar %s", "Bustiera sport %s", "Pantaloni scurti de alergare %s", "Trening complet sport %s"},
                    new String[]{"Nike", "Adidas", "Puma", "Under Armour", "Asics", "Reebok", "New Balance", "Kalenji"}),
            new Family("sport-shoes", Category.IMBRACAMINTE_INCALTAMINTE, Shape.SHOE, new int[]{0xf97316, 0x0ea5e9, 0x111827}, 150, 800,
                    new String[]{"Pantofi sport de alergare %s", "Adidasi sport %s", "Pantofi de alergare trail %s", "Adidasi de antrenament %s"},
                    new String[]{"Nike Pegasus", "Adidas Ultraboost", "Asics Gel-Nimbus", "New Balance 1080", "Puma Velocity", "Hoka Clifton"}),
            new Family("running-gear", Category.SPORT_SANATATE, Shape.SHIRT, new int[]{0x16a34a, 0xf59e0b, 0x2563eb}, 70, 600,
                    new String[]{"Geaca de alergare impermeabila %s", "Tricou de alergare %s", "Vesta sport de alergare %s",
                            "Echipament sport de sala %s", "Colanti sport termici %s", "Hanorac sport de antrenament %s"},
                    new String[]{"Nike", "Adidas", "Salomon", "The North Face", "Asics", "Kalenji"}),
            new Family("football", Category.SPORT_SANATATE, Shape.BALL, new int[]{0xffffff, 0xfacc15, 0x111827}, 50, 700,
                    new String[]{"Minge de fotbal %s", "Ghete de fotbal %s", "Echipament de fotbal %s", "Manusi de portar %s"},
                    new String[]{"Adidas", "Nike", "Puma", "Joma", "Select"}),
            // ---------- Sport equipment
            new Family("bikes", Category.SPORT_SANATATE, Shape.BIKE, new int[]{0x0f766e, 0xdc2626, 0x1f2937}, 900, 9000,
                    new String[]{"Bicicleta MTB %s", "Bicicleta de sosea %s", "Bicicleta de oras %s", "Bicicleta electrica %s"},
                    new String[]{"Cube", "Trek", "Merida", "Scott", "Giant", "Specialized"}),
            new Family("gym", Category.SPORT_SANATATE, Shape.DUMBBELL, new int[]{0x374151, 0x1e3a8a, 0x991b1b}, 80, 1500,
                    new String[]{"Set gantere reglabile %s", "Banca de fitness %s", "Kettlebell %s", "Bara olimpica cu discuri %s"},
                    new String[]{"Bowflex", "Domyos", "Kettler", "inSPORTline"}),
            new Family("rackets", Category.SPORT_SANATATE, Shape.RACKET, new int[]{0x2563eb, 0xea580c, 0x16a34a}, 120, 1200,
                    new String[]{"Racheta de tenis %s", "Racheta de padel %s", "Racheta de badminton %s"},
                    new String[]{"Wilson", "Babolat", "Head", "Yonex"}),
            new Family("outdoor", Category.SPORT_SANATATE, Shape.TENT, new int[]{0x15803d, 0xf59e0b, 0x1d4ed8}, 150, 2500,
                    new String[]{"Cort de camping %s", "Sac de dormit %s", "Rucsac de munte %s", "Placa de snowboard %s"},
                    new String[]{"Quechua", "Coleman", "Deuter", "Burton", "Salomon"}),
            // ---------- Formal and accessories
            new Family("formal", Category.IMBRACAMINTE_INCALTAMINTE, Shape.SHIRT, new int[]{0x78350f, 0x1f2937, 0x7f1d1d}, 150, 2500,
                    new String[]{"Sacou din lana %s", "Camasa office %s", "Rochie de seara %s", "Costum barbatesc %s", "Palton elegant %s",
                            "Pantofi eleganti din piele %s"},
                    new String[]{"Hugo Boss", "Zara", "Massimo Dutti", "Mango", "Tommy Hilfiger", "Armani"}),
            new Family("bags", Category.IMBRACAMINTE_INCALTAMINTE, Shape.BAG, new int[]{0x92400e, 0x111827, 0xbe185d}, 100, 4000,
                    new String[]{"Geanta din piele %s", "Rucsac urban %s", "Portofel din piele %s", "Geanta de umar %s"},
                    new String[]{"Michael Kors", "Guess", "Fossil", "Samsonite", "Coach"}),
            new Family("sunglasses", Category.IMBRACAMINTE_INCALTAMINTE, Shape.GLASSES, new int[]{0x111827, 0x92400e, 0x1e3a8a}, 120, 1200,
                    new String[]{"Ochelari de soare %s", "Ochelari de soare polarizati %s"},
                    new String[]{"Ray-Ban", "Oakley", "Persol", "Carrera"}),
            // ---------- Electronics
            new Family("phones", Category.TELEFOANE_GADGETURI, Shape.PHONE, new int[]{0x1e293b, 0x64748b, 0x1d4ed8}, 500, 6000,
                    new String[]{"Telefon %s 128GB", "Telefon %s 256GB", "Smartphone %s"},
                    new String[]{"Samsung Galaxy S23", "iPhone 14", "iPhone 15 Pro", "Google Pixel 8", "Xiaomi 13T", "OnePlus 12"}),
            new Family("laptops", Category.CALCULATOARE_BIROTICA, Shape.LAPTOP, new int[]{0x9ca3af, 0x1f2937, 0x334155}, 1200, 9000,
                    new String[]{"Laptop %s", "Laptop ultraportabil %s", "Laptop de gaming %s"},
                    new String[]{"Lenovo ThinkPad", "Dell XPS 13", "MacBook Air M2", "ASUS ROG", "HP Spectre", "Acer Swift"}),
            new Family("audio", Category.AUDIO_VIDEO_FOTO, Shape.HEADPHONES, new int[]{0x111827, 0xe5e7eb, 0x1e40af}, 150, 2000,
                    new String[]{"Casti wireless %s", "Casti cu anulare de zgomot %s", "Casti sport bluetooth %s"},
                    new String[]{"Sony WH-1000XM5", "Bose QC45", "JBL Tune", "Sennheiser Momentum", "Beats Studio"}),
            new Family("cameras", Category.AUDIO_VIDEO_FOTO, Shape.CAMERA, new int[]{0x111827, 0x374151, 0x78716c}, 800, 9000,
                    new String[]{"Aparat foto %s", "Aparat foto mirrorless %s", "Obiectiv foto %s"},
                    new String[]{"Canon EOS R6", "Nikon Z6", "Sony Alpha 7", "Fujifilm X-T4", "Canon 50mm"}),
            new Family("gaming", Category.AUDIO_VIDEO_FOTO, Shape.GAMEPAD, new int[]{0x1e3a8a, 0x111827, 0xf8fafc}, 150, 3500,
                    new String[]{"Consola %s", "Controller %s", "Consola de jocuri %s"},
                    new String[]{"PlayStation 5", "Xbox Series X", "Nintendo Switch OLED", "Steam Deck"}),
            // ---------- Watches and jewellery (a sport watch shares "sport")
            new Family("watches", Category.IMBRACAMINTE_INCALTAMINTE, Shape.WATCH, new int[]{0x111827, 0xb45309, 0x64748b}, 300, 9000,
                    new String[]{"Ceas automatic %s", "Ceas de mana %s", "Ceas sport smartwatch %s", "Ceas cronograf %s"},
                    new String[]{"Seiko", "Tissot", "Citizen", "Casio G-Shock", "Garmin Forerunner", "Orient"}),
            new Family("jewels", Category.IMBRACAMINTE_INCALTAMINTE, Shape.RING, new int[]{0xf59e0b, 0xe5e7eb, 0xbe123c}, 150, 5000,
                    new String[]{"Inel din aur %s", "Colier din argint %s", "Cercei cu diamante %s", "Bratara din aur %s"},
                    new String[]{"14K", "18K", "Pandora", "Swarovski", "lucrat manual"}),
            // ---------- Art, home, books & music, vehicles, other
            new Family("art", Category.TURISM_DIVERTISMENT, Shape.PAINTING, new int[]{0x0369a1, 0xb45309, 0x15803d}, 200, 6000,
                    new String[]{"Tablou in ulei %s", "Acuarela %s", "Gravura veche %s"},
                    new String[]{"peisaj de munte", "Delta Dunarii", "natura statica", "portret", "Bucurestiul vechi"}),
            new Family("coins", Category.TURISM_DIVERTISMENT, Shape.COIN, new int[]{0xb45309, 0x9ca3af, 0xa16207}, 50, 4000,
                    new String[]{"Moneda de argint %s", "Set monede %s", "Moneda comemorativa %s"},
                    new String[]{"1939", "Carol I", "Regele Mihai", "BNR 2010", "50 lei 1937"}),
            new Family("home", Category.MOBILA_INTERIOR, Shape.CHAIR, new int[]{0x92400e, 0x374151, 0x0f766e}, 100, 3000,
                    new String[]{"Fotoliu %s", "Scaun de birou %s", "Masa din lemn masiv %s", "Canapea extensibila %s"},
                    new String[]{"IKEA", "Herman Miller", "Mobexpert", "lemn de stejar"}),
            new Family("lamps", Category.MOBILA_INTERIOR, Shape.LAMP, new int[]{0xfacc15, 0x111827, 0x0f766e}, 60, 1200,
                    new String[]{"Lampa de birou %s", "Lustra %s", "Veioza %s"},
                    new String[]{"Philips Hue", "IKEA", "retro din alama", "industriala"}),
            new Family("garden", Category.ANIMALE_PLANTE, Shape.PLANT, new int[]{0x15803d, 0x65a30d, 0x0f766e}, 40, 900,
                    new String[]{"Planta de apartament %s", "Set de gradinarit %s", "Masina de tuns iarba %s"},
                    new String[]{"Ficus", "Monstera", "Bosch", "Gardena"}),
            new Family("books", Category.TURISM_DIVERTISMENT, Shape.BOOK, new int[]{0x7c2d12, 0x1e3a8a, 0x166534}, 20, 600,
                    new String[]{"Carte %s", "Roman %s", "Editie veche %s"},
                    new String[]{"Mihai Eminescu", "Liviu Rebreanu", "Harry Potter", "Mircea Eliade", "Tolkien"}),
            new Family("instruments", Category.INSTRUMENTE_MUZICALE, Shape.GUITAR, new int[]{0x92400e, 0x111827, 0xb91c1c}, 300, 6000,
                    new String[]{"Chitara acustica %s", "Chitara electrica %s", "Pian digital %s"},
                    new String[]{"Yamaha", "Fender", "Gibson", "Ibanez", "Roland", "Casio"}),
            new Family("vinyl", Category.TURISM_DIVERTISMENT, Shape.VINYL, new int[]{0x111827, 0x7c3aed, 0xb91c1c}, 40, 800,
                    new String[]{"Disc vinil %s", "Colectie viniluri %s"},
                    new String[]{"Pink Floyd", "Phoenix", "The Beatles", "Queen", "Maria Tanase"}),
            new Family("cars", Category.TRANSPORT, Shape.CAR, new int[]{0x1f2937, 0x9ca3af, 0x1d4ed8}, 8000, 60000,
                    new String[]{"Autoturism %s", "Masina %s"},
                    new String[]{"Dacia Logan 2018", "Volkswagen Golf 7", "BMW Seria 3", "Skoda Octavia 2019", "Ford Focus 2017"}),
            new Family("moto", Category.TRANSPORT, Shape.MOTO, new int[]{0xdc2626, 0x111827, 0x1d4ed8}, 3000, 30000,
                    new String[]{"Motocicleta %s", "Scuter %s"},
                    new String[]{"Honda CBR", "Yamaha MT-07", "Vespa Primavera", "KTM Duke"}),
            new Family("toys", Category.LUMEA_COPIILOR, Shape.TEDDY, new int[]{0xb45309, 0xf472b6, 0x60a5fa}, 30, 800,
                    new String[]{"Set LEGO %s", "Puzzle 1000 piese %s", "Jucarie de plus %s", "Joc de societate %s"},
                    new String[]{"Technic", "Ravensburger", "Catan", "Star Wars", "Disney"}),
            new Family("hobby", Category.TURISM_DIVERTISMENT, Shape.TELESCOPE, new int[]{0x1f2937, 0x1d4ed8, 0xf8fafc}, 200, 3000,
                    new String[]{"Telescop %s", "Microscop %s", "Imprimanta 3D %s"},
                    new String[]{"Celestron", "Bresser", "Creality", "Levenhuk"}));

    // count listings, families picked round-robin then at random (every family gets its share)
    static List<DemoCatalog.Listing> generate(int count, long seed) {
        Random random = new Random(seed);
        List<DemoCatalog.Listing> listings = new ArrayList<>(count);
        for (int i = 0; i < count; i++) {
            Family family = i < FAMILIES.size() * 4 ? FAMILIES.get(i % FAMILIES.size()) : FAMILIES.get(random.nextInt(FAMILIES.size()));
            String brand = family.brands()[random.nextInt(family.brands().length)];
            String name = String.format(family.names()[random.nextInt(family.names().length)], brand);
            String color = COLORS[random.nextInt(COLORS.length)];
            String size = family.shape() == Shape.SHOE ? "marimea " + SHOE_SIZES[random.nextInt(SHOE_SIZES.length)]
                    : family.shape() == Shape.SHIRT ? "marimea " + SIZES[random.nextInt(SIZES.length)] : null;
            if (size != null && name.length() < 60) {
                name = name + ", " + color;
            }
            String description = capitalize(CONDITION[random.nextInt(CONDITION.length)]) + (size == null ? "" : ", " + size) + ", culoare " + color
                    + ". " + brand + " - predare personala sau curier, cu factura daca o ai. Intreaba orice inainte sa licitezi.";
            int price = roundPrice(family.minPrice() + random.nextDouble() * (family.maxPrice() - family.minPrice()));
            int start = Math.max(10, roundPrice(price * (0.45 + random.nextDouble() * 0.3)));
            int buyNow = random.nextInt(10) < 7 ? price : 0; // 70% with "buy now"
            listings.add(new DemoCatalog.Listing(name.length() > 100 ? name.substring(0, 100) : name, description, family.category(), family.shape(),
                    start, buyNow, family.colors()[random.nextInt(family.colors().length)], DemoCatalog.Kind.ENGLISH));
        }
        return listings;
    }

    private static int roundPrice(double value) {
        int step = value < 100 ? 5 : value < 1000 ? 10 : value < 10000 ? 50 : 500;
        return (int) Math.max(step, Math.round(value / step) * step);
    }

    private static String capitalize(String text) {
        return Character.toUpperCase(text.charAt(0)) + text.substring(1);
    }
}
