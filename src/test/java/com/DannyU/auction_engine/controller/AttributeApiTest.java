package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.JwtService;
import com.DannyU.auction_engine.service.TaxonomyService;
import com.jayway.jsonpath.JsonPath;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasItems;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Characteristics of listings per group: the definitions, what a seller may fill in, the guesses from the text,
// the search filters with their counts, and what an edit keeps
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class AttributeApiTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private TaxonomyService taxonomyService;

    private String word;
    private String token;

    @BeforeEach
    void setUp() {
        word = "carac" + UUID.randomUUID().toString().substring(0, 8);
        User seller = new User();
        seller.setUsername("vanzator_" + word);
        seller.setEmail(seller.getUsername() + "@test.ro");
        seller.setPassword("x");
        userRepository.save(seller);
        token = "Bearer " + jwtService.generateToken(seller.getUsername());
    }

    @Test
    void definitionsOfAGroupApplyToItsSubcategories() throws Exception {
        mockMvc.perform(get("/api/categories/attributes").param("sub", "telefoane-mobile-smartphone-uri"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[*].key").value(hasItems("marca", "memorie", "culoare", "stare")))
                .andExpect(jsonPath("$[1].kind").value("SELECT"))
                .andExpect(jsonPath("$[1].options").value(hasItem("128 GB")));
        mockMvc.perform(get("/api/categories/attributes").param("sub", "autoturisme"))
                .andExpect(jsonPath("$[1].key").value("an"))
                .andExpect(jsonPath("$[1].kind").value("NUMBER"));
        mockMvc.perform(get("/api/categories/attributes").param("sub", "nu-exista")).andExpect(status().isBadRequest());
    }

    @Test
    void sellerValuesAreCheckedAndStoredTheWayTheListWritesThem() throws Exception {
        String phone = create("{\"name\": \"Telefon " + word + "\", \"startPrice\": 100, \"category\": \"TELEFOANE_GADGETURI\", \"subcategoryId\": "
                + id("telefoane-mobile-smartphone-uri") + ", \"attributes\": {\"memorie\": \"128 gb\", \"stare\": \"foarte buna\", \"culoare\": \"\"}}");
        assertJson(phone, "$.attributes.memorie", "128 GB");
        assertJson(phone, "$.attributes.stare", "Foarte buna");
        assertJson(phone, "$.attributes.culoare", null);

        refused("{\"name\": \"A " + word + "\", \"startPrice\": 100, \"category\": \"TELEFOANE_GADGETURI\", \"subcategoryId\": "
                + id("telefoane-mobile-smartphone-uri") + ", \"attributes\": {\"memorie\": \"3 GB\"}}", "Memorie: alege una din valorile din lista.");
        refused("{\"name\": \"B " + word + "\", \"startPrice\": 100, \"category\": \"TELEFOANE_GADGETURI\", \"subcategoryId\": "
                + id("telefoane-mobile-smartphone-uri") + ", \"attributes\": {\"rulaj\": \"5000\"}}", "Caracteristica necunoscuta pentru aceasta subcategorie: rulaj");
        refused("{\"name\": \"C " + word + "\", \"startPrice\": 100, \"category\": \"TRANSPORT\", \"subcategoryId\": "
                + id("autoturisme") + ", \"attributes\": {\"an\": \"1850\"}}", "An fabricatie trebuie sa fie un numar intre 1900 si 2027.");
    }

    @Test
    void listingsWithoutCharacteristicsGetThemGuessedFromTheText() throws Exception {
        String phone = create("{\"name\": \"iPhone 13 Pro 256GB negru " + word + "\", \"description\": \"Folosit, baterie 90%\", \"startPrice\": 100, "
                + "\"category\": \"TELEFOANE_GADGETURI\"}");
        assertJson(phone, "$.attributes.marca", "Apple");
        assertJson(phone, "$.attributes.memorie", "256 GB");
        assertJson(phone, "$.attributes.culoare", "Negru");
        assertJson(phone, "$.attributes.stare", "Buna");

        String car = create("{\"name\": \"Dacia Logan 2015 1.5 dCi " + word + "\", \"description\": \"180.000 km, ca noua\", \"startPrice\": 100, "
                + "\"category\": \"TRANSPORT\", \"subcategoryId\": " + id("autoturisme") + "}");
        assertJson(car, "$.attributes.marca", "Dacia");
        assertJson(car, "$.attributes.an", "2015");
        assertJson(car, "$.attributes.rulaj", "180000");
        assertJson(car, "$.attributes.combustibil", "Motorina");
        assertJson(car, "$.attributes.stare", "Foarte buna");
    }

    @Test
    void searchFiltersByCharacteristicsAndCountsTheValues() throws Exception {
        String sub = "telefoane-mobile-smartphone-uri";
        for (String[] phone : new String[][]{{"128 GB", "Samsung"}, {"256 GB", "Samsung"}, {"256 GB", "Apple"}}) {
            create("{\"name\": \"Telefon " + word + "\", \"startPrice\": 100, \"category\": \"TELEFOANE_GADGETURI\", \"subcategoryId\": " + id(sub)
                    + ", \"attributes\": {\"memorie\": \"" + phone[0] + "\", \"marca\": \"" + phone[1] + "\"}}");
        }
        mockMvc.perform(get("/api/items/search").param("q", word).param("sub", sub).param("a.memorie", "256 GB"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(2))
                // a characteristic's counts ignore its own filter, the others' counts follow it
                .andExpect(jsonPath("$.attributeCounts.memorie['128 GB']").value(1))
                .andExpect(jsonPath("$.attributeCounts.memorie['256 GB']").value(2))
                .andExpect(jsonPath("$.attributeCounts.marca.Samsung").value(1))
                .andExpect(jsonPath("$.attributeCounts.marca.Apple").value(1));
        mockMvc.perform(get("/api/items/search").param("q", word).param("sub", sub).param("a.memorie", "128 GB,256 GB").param("a.marca", "Samsung"))
                .andExpect(jsonPath("$.total").value(2));
        // unknown values and keys are ignored
        mockMvc.perform(get("/api/items/search").param("q", word).param("sub", sub).param("a.memorie", "9 GB").param("a.nimic", "x"))
                .andExpect(jsonPath("$.total").value(3));

        String cars = "autoturisme";
        for (String year : new String[]{"2008", "2015", "2021"}) {
            create("{\"name\": \"Masina " + word + "\", \"startPrice\": 100, \"category\": \"TRANSPORT\", \"subcategoryId\": " + id(cars)
                    + ", \"attributes\": {\"an\": \"" + year + "\"}}");
        }
        mockMvc.perform(get("/api/items/search").param("q", word).param("sub", cars).param("a.an.min", "2010").param("a.an.max", "2020"))
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].attributes.an").value("2015"));
    }

    @Test
    void anEditKeepsTheCharacteristicsThatStillFit() throws Exception {
        String phone = create("{\"name\": \"Telefon " + word + "\", \"startPrice\": 100, \"category\": \"TELEFOANE_GADGETURI\", \"subcategoryId\": "
                + id("telefoane-mobile-smartphone-uri") + ", \"attributes\": {\"memorie\": \"64 GB\", \"stare\": \"Nou\"}}");
        Integer itemId = JsonPath.read(phone, "$.id");
        // no attributes sent: kept
        mockMvc.perform(put("/api/items/" + itemId).header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"Telefon " + word + "\", \"startPrice\": 120, \"category\": \"TELEFOANE_GADGETURI\", \"subcategoryId\": "
                                + id("telefoane-mobile-smartphone-uri") + "}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.attributes.memorie").value("64 GB"));
        // moved to the smartwatches: memory doesn't exist there, the condition does
        mockMvc.perform(put("/api/items/" + itemId).header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"Ceas " + word + "\", \"startPrice\": 120, \"category\": \"TELEFOANE_GADGETURI\", \"subcategoryId\": "
                                + id("smartwatch-si-bratari-fitness") + "}"))
                .andExpect(jsonPath("$.attributes.memorie").doesNotExist())
                .andExpect(jsonPath("$.attributes.stare").value("Nou"));
    }

    private Integer id(String slug) {
        return taxonomyService.bySlug(slug).orElseThrow().getId();
    }

    private String create(String json) throws Exception {
        return mockMvc.perform(post("/api/items").header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }

    private void refused(String json, String message) throws Exception {
        mockMvc.perform(post("/api/items").header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.eroare").value(message));
    }

    private static void assertJson(String json, String path, String expected) {
        Object actual;
        try {
            actual = JsonPath.read(json, path);
        } catch (com.jayway.jsonpath.PathNotFoundException e) {
            actual = null;
        }
        org.assertj.core.api.Assertions.assertThat(actual).as(path + " in " + json).isEqualTo(expected);
    }
}
