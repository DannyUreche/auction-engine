package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.entity.Subcategory;
import jakarta.persistence.EntityManager;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Arrays;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

// Understands what people type in the search box. Each word of the query becomes a Term that the database matches with
// plain LIKE patterns over items.search_doc (ItemSearchService + V58): the word itself ignoring diacritics and case,
// the listing words a typo or another form away from it (found in an in-memory vocabulary of the active listings:
// bicicelta -> bicicleta, telefoane -> telefon), its stem, synonyms, Romanian/English pairs and narrower brand names,
// the subcategories and categories whose names fit (so "telefon" also finds an "iPhone 13" filed under "Telefoane
// mobile"), and a glued model number split apart (iphone15 -> "iphone 15"). It also offers "did you mean".
// The pure logic is static and unit-tested.
@Service
@RequiredArgsConstructor
public class SmartSearch {

    // contains: matched anywhere in the text (stems, split model numbers); prefixes: synonyms, matched at the start
    // of a word ("role" must not hit "controlere"); wholeWords: short synonyms (tv, pc, car), matched as a whole word;
    // nearWords: listing words a typo or another form away, matched as whole words
    public record Term(String word, Set<String> contains, Set<String> prefixes, Set<String> wholeWords,
                       Set<String> nearWords, Set<Integer> subcategoryIds, Set<Category> categories) {

        // under 4 letters the typed word itself only counts at the start of a word ("tel" -> telefon, not "hotel")
        public boolean shortWord() {
            return word.length() < 4;
        }
    }

    // Short words that say nothing about the item; dropped unless the query has nothing else
    static final Set<String> FILLER = Set.of("de", "si", "cu", "la", "in", "din", "pe", "pt", "pentru", "un", "o", "sau",
            "ca", "fara", "the", "and", "for", "of", "with", "a", "an");

    // Words of category and subcategory names that would match half the site
    private static final Set<String> GENERIC = Set.of("alte", "altele", "diverse", "totul", "lumea", "tehnica", "uz",
            "set", "seturi", "produse", "articole", "obiecte", "casa", "oficiu");

    private static final int MAX_WORDS = 8;
    private static final int MAX_NEAR_WORDS = 25;

    private final TaxonomyService taxonomyService;
    private final EntityManager entityManager;

    // how long the vocabulary is reused: new listings join the typo matching within 10 minutes, and the words of
    // every active listing leave the database 6 times an hour instead of 60 (tests: 0 = read it again every query)
    @Value("${app.search.vocabulary-seconds:600}")
    private long vocabularySeconds = 600;
    private volatile Map<String, Integer> vocabulary;
    private volatile long vocabularyLoadedAt;

    public List<Term> terms(String q) {
        List<Term> terms = new ArrayList<>();
        for (String word : words(q)) {
            Set<String> related = SYNONYMS.equivalents(word);
            Set<String> contains = new LinkedHashSet<>();
            Set<String> prefixes = new LinkedHashSet<>();
            Set<String> wholeWords = new LinkedHashSet<>();
            String stem = stem(word);
            if (!stem.equals(word) && stem.length() >= 5) {
                contains.add(stem);
            }
            String split = splitModel(word);
            if (split != null) {
                contains.add(split);
            }
            for (String other : SYNONYMS.expansions(word)) {
                if (other.equals(word)) {
                    continue;
                }
                (other.length() <= 3 ? wholeWords : prefixes).add(other);
                String otherStem = stem(other);
                if (!otherStem.equals(other) && otherStem.length() >= 5) {
                    prefixes.add(otherStem); // "bike" also finds "biciclete"
                }
            }
            Set<Integer> subcategories = new HashSet<>();
            Set<Category> categories = EnumSet.noneOf(Category.class);
            for (String meaning : related) {
                matchTaxonomy(meaning, subcategories, categories);
            }
            terms.add(new Term(word, contains, prefixes, wholeWords, nearWords(word, vocabulary()), subcategories, categories));
        }
        return terms;
    }

    // Subcategories (a group brings its children) and categories with a name word that fits
    private void matchTaxonomy(String word, Set<Integer> subcategories, Set<Category> categories) {
        if (word.length() < 3 || word.chars().allMatch(Character::isDigit)) {
            return;
        }
        List<Subcategory> all = taxonomyService.subcategories();
        for (Subcategory sub : all) {
            if (nameFits(word, sub.getName())) {
                subcategories.add(sub.getId());
                if (sub.getLevel() == 2) {
                    all.stream().filter(child -> sub.getId().equals(child.getParentId())).forEach(child -> subcategories.add(child.getId()));
                }
            }
        }
        if (!subcategories.isEmpty()) {
            return; // a whole category only when no subcategory says it better
        }
        for (Category category : Category.values()) {
            if (category != Category.DIVERSE && nameFits(word, category.getLabel())) {
                categories.add(category);
            }
        }
    }

    static boolean nameFits(String word, String name) {
        for (String candidate : plain(name).split("[^a-z0-9]+")) {
            if (candidate.length() >= 3 && !FILLER.contains(candidate) && !GENERIC.contains(candidate) && fits(word, candidate)) {
                return true;
            }
        }
        return false;
    }

    // One word of a name against one query word: equal, the beginning of it (still typing), the same stem,
    // or a small typo (as in the database: 1 edit for 4-6 letters, 2 from 7)
    static boolean fits(String word, String candidate) {
        if (candidate.equals(word)) {
            return true;
        }
        if (word.length() >= 4 && candidate.startsWith(word)) {
            return true;
        }
        if (stemsMeet(word, candidate)) {
            return true;
        }
        int allowed = allowedEdits(word.length());
        return allowed > 0 && Math.abs(candidate.length() - word.length()) <= allowed && distance(word, candidate) <= allowed;
    }

    // Two forms of the same word: equal stems, or one stem starting the other (telefoane -> telefo, telefon)
    static boolean stemsMeet(String a, String b) {
        String first = stem(a);
        String second = stem(b);
        if (first.length() < 4 || second.length() < 4) {
            return false;
        }
        // a prefix only when it is long and the rest is short ("smart" is not a form of "smartphone")
        return first.equals(second)
                || (Math.min(first.length(), second.length()) >= 5 && Math.abs(first.length() - second.length()) <= 2
                && (first.startsWith(second) || second.startsWith(first)));
    }

    static int allowedEdits(int length) {
        return length >= 7 ? 2 : length >= 4 ? 1 : 0;
    }

    // The query as search words: lower case, no diacritics, only letters and digits (safe in LIKE and regex)
    public static List<String> words(String q) {
        if (q == null || q.isBlank()) {
            return List.of();
        }
        List<String> words = Arrays.stream(plain(q).split("[^a-z0-9]+")).filter(word -> !word.isEmpty()).distinct().toList();
        List<String> meaningful = words.stream().filter(word -> !FILLER.contains(word) && word.length() > 1).toList();
        return (meaningful.isEmpty() ? words : meaningful).stream().limit(MAX_WORDS).toList();
    }

    public static String plain(String text) {
        return Normalizer.normalize(text.toLowerCase(Locale.ROOT), Normalizer.Form.NFD).replaceAll("\\p{M}", "");
    }

    private static final String[] SUFFIXES = {"urilor", "elor", "ilor", "ului", "uri", "ele", "ile", "lor", "ane", "ul",
            "ii", "ei", "le", "ea", "e", "i", "a", "u"};

    // A light Romanian stemmer: drops the usual plural / article endings while at least 4 letters remain
    // (bicicleta, biciclete, bicicletele -> biciclet; telefoane -> telefo; laptopuri -> laptop)
    static String stem(String word) {
        if (word.length() < 5 || !word.chars().allMatch(Character::isLetter)) {
            return word;
        }
        for (String suffix : SUFFIXES) {
            if (word.endsWith(suffix) && word.length() - suffix.length() >= 4) {
                return word.substring(0, word.length() - suffix.length());
            }
        }
        return word;
    }

    // "iphone15" -> "iphone 15", "s23ultra" -> "s23 ultra"; null when there is nothing to split
    static String splitModel(String word) {
        String split = word.replaceAll("(?<=[a-z]{3})(?=[0-9])", " ").replaceAll("(?<=[0-9])(?=[a-z]{2})", " ");
        return split.equals(word) ? null : split;
    }

    // Edit distance where inserting, deleting or replacing a letter and swapping two neighbours each cost 1
    // (optimal string alignment: "laptpo" is one typo away from "laptop", not two)
    static int distance(String a, String b) {
        int[][] d = new int[a.length() + 1][b.length() + 1];
        for (int i = 0; i <= a.length(); i++) {
            d[i][0] = i;
        }
        for (int j = 0; j <= b.length(); j++) {
            d[0][j] = j;
        }
        for (int i = 1; i <= a.length(); i++) {
            for (int j = 1; j <= b.length(); j++) {
                int cost = a.charAt(i - 1) == b.charAt(j - 1) ? 0 : 1;
                d[i][j] = Math.min(d[i - 1][j - 1] + cost, Math.min(d[i - 1][j], d[i][j - 1]) + 1);
                if (i > 1 && j > 1 && a.charAt(i - 1) == b.charAt(j - 2) && a.charAt(i - 2) == b.charAt(j - 1)) {
                    d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
                }
            }
        }
        return d[a.length()][b.length()];
    }

    // Every word of the active listings with the number of listings that use it, read again after vocabularySeconds
    Map<String, Integer> vocabulary() {
        Map<String, Integer> words = vocabulary;
        long now = System.currentTimeMillis();
        if (words == null || now - vocabularyLoadedAt >= vocabularySeconds * 1000) {
            words = new HashMap<>();
            for (Object row : entityManager.createNativeQuery("""
                    SELECT w || ':' || count(*) FROM items, unnest(string_to_array(trim(search_doc), ' ')) AS w
                    WHERE active AND w <> '' GROUP BY w""").getResultList()) {
                String text = (String) row;
                int colon = text.lastIndexOf(':');
                words.put(text.substring(0, colon), Integer.parseInt(text.substring(colon + 1)));
            }
            vocabulary = words;
            vocabularyLoadedAt = now;
        }
        return words;
    }

    // Listing words a typo or another form away from the query word (not the ones that contain it: LIKE finds those),
    // the closest and most used first
    static Set<String> nearWords(String word, Map<String, Integer> vocabulary) {
        if (word.length() < 4 || !word.chars().allMatch(Character::isLetter)) {
            return Set.of();
        }
        int allowed = allowedEdits(word.length());
        List<Map.Entry<String, Integer>> found = new ArrayList<>();
        Map<String, Integer> distances = new HashMap<>();
        for (Map.Entry<String, Integer> entry : vocabulary.entrySet()) {
            String candidate = entry.getKey();
            if (candidate.contains(word) || candidate.length() < 3) {
                continue;
            }
            if (Math.abs(candidate.length() - word.length()) <= allowed) {
                int distance = distance(word, candidate);
                if (distance <= allowed) {
                    distances.put(candidate, distance);
                    found.add(entry);
                    continue;
                }
            }
            if (stemsMeet(word, candidate)) {
                distances.put(candidate, allowed + 1);
                found.add(entry);
            }
        }
        return found.stream()
                .sorted(Comparator.<Map.Entry<String, Integer>>comparingInt(e -> distances.get(e.getKey()))
                        .thenComparing(Map.Entry::getValue, Comparator.reverseOrder())
                        .thenComparing(Map.Entry::getKey))
                .limit(MAX_NEAR_WORDS).map(Map.Entry::getKey)
                .collect(java.util.stream.Collectors.toCollection(LinkedHashSet::new));
    }

    // "Did you mean": each query word that no active listing contains (and that isn't understood through a synonym)
    // becomes the closest listing word with a real typo between them; null when nothing changes
    public String didYouMean(List<Term> terms) {
        return didYouMean(terms, vocabulary());
    }

    static String didYouMean(List<Term> terms, Map<String, Integer> vocabulary) {
        boolean changed = false;
        List<String> corrected = new ArrayList<>();
        for (Term term : terms) {
            String word = term.word();
            String better = null;
            if (word.length() >= 4 && word.chars().allMatch(Character::isLetter)
                    && vocabulary.keySet().stream().noneMatch(w -> w.contains(word)
                    || term.prefixes().stream().anyMatch(w::startsWith) || term.wholeWords().contains(w))) {
                // a real typo, not just another form of a word the listings use ("telefoane" next to "telefon")
                better = term.nearWords().stream()
                        .filter(near -> distance(word, near) <= allowedEdits(word.length()) && !stemsMeet(word, near))
                        .findFirst().orElse(null);
            }
            changed |= better != null;
            corrected.add(better == null ? word : better);
        }
        return changed ? String.join(" ", corrected) : null;
    }

    // Synonyms: plain groups mean the same thing (either word finds the others); a narrower list adds brands and
    // models to a general word ("telefon" also finds "iphone"), but not the other way round
    static final Synonyms SYNONYMS = new Synonyms()
            .same("bicicleta", "bike", "bicycle")
            .same("trotineta", "scooter")
            .same("telefon", "smartphone", "phone", "mobil")
            .narrower("telefon", "iphone", "samsung", "galaxy", "xiaomi", "huawei", "motorola", "nokia", "pixel", "oneplus")
            .same("laptop", "notebook", "ultrabook")
            .narrower("laptop", "macbook", "thinkpad", "chromebook")
            .same("calculator", "pc", "desktop", "computer")
            .same("tableta", "tablet")
            .narrower("tableta", "ipad")
            .same("televizor", "tv", "televiziune", "television")
            .same("consola", "console")
            .narrower("consola", "playstation", "ps4", "ps5", "xbox", "nintendo")
            .same("casti", "headphones", "earbuds", "headset")
            .narrower("casti", "airpods")
            .same("ceas", "watch", "smartwatch")
            .same("monitor", "display", "ecran")
            .same("imprimanta", "printer")
            .same("tastatura", "keyboard")
            .same("boxa", "boxe", "speaker", "difuzor")
            .same("foto", "dslr", "mirrorless")
            .same("masina", "autoturism", "auto", "car", "autovehicul")
            .narrower("masina", "dacia", "bmw", "audi", "volkswagen", "vw", "ford", "opel", "renault", "skoda", "toyota", "mercedes")
            .same("motocicleta", "moto", "motorcycle")
            .same("anvelope", "cauciucuri", "pneuri", "tires", "tyres")
            .same("apartament", "apartment", "flat")
            .same("casa", "vila", "house")
            .same("canapea", "sofa", "coltar")
            .same("pat", "bed")
            .same("masa", "table")
            .same("birou", "desk")
            .same("scaun", "chair")
            .same("fotoliu", "armchair")
            .same("dulap", "sifonier", "wardrobe")
            .same("mobila", "mobilier", "furniture")
            .same("frigider", "fridge", "refrigerator")
            .same("aragaz", "stove")
            .same("cuptor", "oven")
            .same("microunde", "microwave")
            .same("aspirator", "vacuum")
            .same("haine", "imbracaminte", "clothes", "clothing")
            .same("geaca", "jacheta", "jacket", "scurta")
            .same("palton", "pardesiu", "coat")
            .same("pantofi", "incaltaminte", "shoes")
            .same("adidasi", "sneakers", "tenisi")
            .same("cizme", "ghete", "boots")
            .same("rochie", "dress")
            .same("tricou", "tshirt")
            .same("blugi", "jeans")
            .same("pantaloni", "trousers", "pants")
            .same("geanta", "poseta", "bag", "handbag")
            .same("rucsac", "ghiozdan", "backpack")
            .same("carte", "book")
            .same("jucarie", "toy")
            .narrower("jucarie", "lego", "puzzle", "papusa")
            .same("caine", "catel", "dog", "puppy")
            .same("pisica", "pisoi", "cat", "kitten")
            .same("bijuterii", "jewelry", "jewellery")
            .same("inel", "ring")
            .same("colier", "lantisor", "necklace")
            .same("cercei", "earrings")
            .same("parfum", "perfume", "fragrance")
            .same("chitara", "guitar")
            .same("pian", "piano")
            .same("unelte", "scule", "tools")
            .same("bormasina", "drill")
            .same("gradina", "garden")
            .same("tablou", "pictura", "painting")
            .same("moneda", "monede", "coin", "coins")
            .same("timbru", "timbre", "stamps")
            .same("vin", "wine")
            .same("bebelus", "bebe", "baby")
            .same("carucior", "stroller")
            .same("cort", "tent")
            .same("schiuri", "ski")
            .same("patine", "role", "skates");

    static final class Synonyms {
        private final Map<String, Set<String>> same = new HashMap<>();
        private final Map<String, Set<String>> narrower = new HashMap<>();

        Synonyms same(String... words) {
            for (String word : words) {
                same.computeIfAbsent(word, w -> new LinkedHashSet<>()).addAll(List.of(words));
            }
            return this;
        }

        Synonyms narrower(String general, String... specific) {
            narrower.computeIfAbsent(general, w -> new LinkedHashSet<>()).addAll(List.of(specific));
            return this;
        }

        // the dictionary entry for a typed word: exact, or the same stem ("biciclete" -> "bicicleta")
        private String entry(String word) {
            if (same.containsKey(word) || narrower.containsKey(word)) {
                return word;
            }
            for (String key : same.keySet()) {
                if (stemsMeet(word, key)) {
                    return key;
                }
            }
            return word;
        }

        // the word and what means the same (used to find categories)
        Set<String> equivalents(String word) {
            Set<String> result = new LinkedHashSet<>();
            result.add(word);
            result.addAll(same.getOrDefault(entry(word), Set.of()));
            return result;
        }

        // what a listing may say instead: the same meaning plus the narrower words of each of them
        Set<String> expansions(String word) {
            Set<String> result = new LinkedHashSet<>(equivalents(word));
            for (String meaning : List.copyOf(result)) {
                result.addAll(narrower.getOrDefault(meaning, Set.of()));
            }
            return result;
        }
    }
}
