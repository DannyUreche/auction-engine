package com.DannyU.auction_engine.service;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

// Titles, price range and picture shape for every subcategory (src/main/resources/demo/catalog-subcategories.txt),
// used by DemoDataService.generateMonth so the monthly demo catalog covers every corner of the site.
final class DemoMonthCatalog {

    record Entry(String slug, int minPrice, int maxPrice, DemoImagePainter.Shape shape, List<String> titles) {
    }

    private static final String RESOURCE = "/demo/catalog-subcategories.txt";
    private static volatile List<Entry> entries;

    private DemoMonthCatalog() {
    }

    static List<Entry> entries() {
        if (entries == null) {
            entries = load();
        }
        return entries;
    }

    private static List<Entry> load() {
        InputStream in = DemoMonthCatalog.class.getResourceAsStream(RESOURCE);
        if (in == null) {
            throw new IllegalStateException("Missing " + RESOURCE);
        }
        List<Entry> list = new ArrayList<>();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                line = line.strip();
                if (line.isEmpty() || line.startsWith("#")) {
                    continue;
                }
                String[] parts = line.split("\\|");
                if (parts.length != 5) {
                    throw new IllegalStateException("Bad line in " + RESOURCE + ": " + line);
                }
                DemoImagePainter.Shape shape;
                try {
                    shape = DemoImagePainter.Shape.valueOf(parts[3].strip());
                } catch (IllegalArgumentException e) {
                    shape = DemoImagePainter.Shape.BOX;
                }
                List<String> titles = new ArrayList<>();
                for (String title : parts[4].split(";")) {
                    if (!title.isBlank()) {
                        titles.add(title.strip());
                    }
                }
                list.add(new Entry(parts[0].strip(), Integer.parseInt(parts[1].strip()), Integer.parseInt(parts[2].strip()),
                        shape, List.copyOf(titles)));
            }
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return List.copyOf(list);
    }

    static int roundPrice(double value) {
        int step = value < 100 ? 5 : value < 1000 ? 10 : value < 10000 ? 50 : 500;
        return (int) Math.max(step, Math.round(value / step) * step);
    }
}
