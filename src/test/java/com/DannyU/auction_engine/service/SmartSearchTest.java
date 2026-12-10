package com.DannyU.auction_engine.service;

import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;

// The pure parts of the query understanding: words, stems, typos, synonyms
class SmartSearchTest {

    @Test
    void queryWordsLoseDiacriticsCaseAndFillerWords() {
        assertThat(SmartSearch.words("Bicicletă de MUNTE, roșie!")).containsExactly("bicicleta", "munte", "rosie");
        assertThat(SmartSearch.words("ştiu  ţară")).containsExactly("stiu", "tara");
        assertThat(SmartSearch.words("de")).containsExactly("de");
        assertThat(SmartSearch.words("%_'")).isEmpty();
        assertThat(SmartSearch.words(null)).isEmpty();
    }

    @Test
    void romanianWordFormsShareAStem() {
        assertThat(SmartSearch.stem("bicicleta")).isEqualTo("biciclet");
        assertThat(SmartSearch.stem("biciclete")).isEqualTo("biciclet");
        assertThat(SmartSearch.stem("bicicletele")).isEqualTo("biciclet");
        assertThat(SmartSearch.stem("laptopuri")).isEqualTo("laptop");
        assertThat(SmartSearch.stem("ps5")).isEqualTo("ps5");
        assertThat(SmartSearch.stem("casa")).isEqualTo("casa");
        assertThat(SmartSearch.stemsMeet("telefoane", "telefon")).isTrue();
        assertThat(SmartSearch.stemsMeet("masa", "casa")).isFalse();
        assertThat(SmartSearch.stemsMeet("smartphone", "smart")).isFalse();
        assertThat(SmartSearch.nameFits("smartphone", "Smart TV")).isFalse();
    }

    @Test
    void namesFitTyposPrefixesAndOtherFormsButNotFarWords() {
        assertThat(SmartSearch.nameFits("telefon", "Telefoane mobile")).isTrue();
        assertThat(SmartSearch.nameFits("biciclete", "Biciclete si trotinete")).isTrue();
        assertThat(SmartSearch.nameFits("bicicleta", "Biciclete si trotinete")).isTrue();
        assertThat(SmartSearch.nameFits("lapt", "Laptopuri")).isTrue();
        assertThat(SmartSearch.nameFits("lpatopuri", "Laptopuri")).isTrue();
        assertThat(SmartSearch.nameFits("laptopr", "Laptopuri")).isTrue();
        assertThat(SmartSearch.nameFits("casti", "Castroane si boluri")).isFalse();
        assertThat(SmartSearch.nameFits("pentru", "Accesorii pentru telefoane")).isFalse();
        assertThat(SmartSearch.distance("bicicelta", "bicicleta")).isEqualTo(1);
        assertThat(SmartSearch.distance("laptpo", "laptop")).isEqualTo(1);
        assertThat(SmartSearch.distance("samsng", "samsung")).isEqualTo(1);
    }

    @Test
    void synonymsWorkBothWaysAndBrandsOnlyFromTheGeneralWord() {
        assertThat(SmartSearch.SYNONYMS.expansions("bike")).contains("bicicleta", "bicycle");
        assertThat(SmartSearch.SYNONYMS.expansions("biciclete")).contains("bike");
        assertThat(SmartSearch.SYNONYMS.expansions("telefon")).contains("smartphone", "iphone", "samsung");
        assertThat(SmartSearch.SYNONYMS.expansions("iphone")).containsExactly("iphone");
        assertThat(SmartSearch.SYNONYMS.expansions("xyzabc")).containsExactly("xyzabc");
    }

    @Test
    void gluedModelNumbersAreSplit() {
        assertThat(SmartSearch.splitModel("iphone15")).isEqualTo("iphone 15");
        assertThat(SmartSearch.splitModel("s23ultra")).isEqualTo("s23 ultra");
        assertThat(SmartSearch.splitModel("ps5")).isNull();
        assertThat(SmartSearch.splitModel("bicicleta")).isNull();
    }

    @Test
    void typosAndOtherFormsAreLookedUpAmongTheListingWords() {
        Map<String, Integer> vocabulary = Map.of("bicicleta", 5, "biciclete", 2, "castronul", 1, "telefon", 4, "zumbalix", 1);
        assertThat(SmartSearch.nearWords("bicicelta", vocabulary)).containsExactly("bicicleta", "biciclete");
        assertThat(SmartSearch.nearWords("laptpo", Map.of("laptop", 1))).containsExactly("laptop");
        assertThat(SmartSearch.nearWords("biciclta", vocabulary)).containsExactly("bicicleta", "biciclete");
        assertThat(SmartSearch.nearWords("telefoane", vocabulary)).containsExactly("telefon");
        assertThat(SmartSearch.nearWords("casti", vocabulary)).isEmpty();
        assertThat(SmartSearch.nearWords("tel", vocabulary)).isEmpty();

        SmartSearch.Term typo = new SmartSearch.Term("zumbalyx", Set.of(), Set.of(), Set.of(),
                SmartSearch.nearWords("zumbalyx", vocabulary), Set.of(), Set.of());
        SmartSearch.Term known = new SmartSearch.Term("telefon", Set.of(), Set.of(), Set.of(), Set.of(), Set.of(), Set.of());
        assertThat(SmartSearch.didYouMean(List.of(typo, known), vocabulary)).isEqualTo("zumbalix telefon");
        assertThat(SmartSearch.didYouMean(List.of(known), vocabulary)).isNull();
        SmartSearch.Term plural = new SmartSearch.Term("telefoane", Set.of(), Set.of(), Set.of(),
                SmartSearch.nearWords("telefoane", vocabulary), Set.of(), Set.of());
        assertThat(SmartSearch.didYouMean(List.of(plural), vocabulary)).isNull();
    }
}
