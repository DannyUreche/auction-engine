package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.AuctionType;
import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.ItemRepository;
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

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Categories -> groups -> subcategories: the public tree, the "sub" search filter (a group includes its
// subcategories), several auction types at once, and the subcategory of a new listing (chosen or guessed)
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class TaxonomyApiTest {

    private static final String PHONES = "telefoane-mobile";
    private static final String SMARTPHONES = "telefoane-mobile-smartphone-uri";

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private ItemRepository itemRepository;
    @Autowired
    private TaxonomyService taxonomyService;
    @Autowired
    private JwtService jwtService;

    private String word;
    private User seller;

    @BeforeEach
    void setUp() {
        word = "arbore" + UUID.randomUUID().toString().substring(0, 8);
        seller = new User();
        seller.setUsername("vanzator_" + word);
        seller.setEmail(seller.getUsername() + "@test.ro");
        seller.setPassword("x");
        userRepository.save(seller);
    }

    @Test
    void treeHasEveryCategoryWithGroupsAndSubcategories() throws Exception {
        mockMvc.perform(get("/api/categories/tree"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(Category.values().length))
                .andExpect(jsonPath("$[0].code").value("TRANSPORT"))
                .andExpect(jsonPath("$[2].groups[0].slug").value(PHONES))
                .andExpect(jsonPath("$[2].groups[0].children[0].slug").value(SMARTPHONES));
        // Every category has at least one group and every group at least one subcategory
        taxonomyService.tree().forEach(category -> {
            assertThat(category.groups()).as(category.code()).isNotEmpty();
            category.groups().forEach(group -> assertThat(group.children()).as(group.slug()).isNotEmpty());
        });
    }

    @Test
    void searchBySubcategoryIncludesTheGroupsChildren() throws Exception {
        Integer smartphones = taxonomyService.bySlug(SMARTPHONES).orElseThrow().getId();
        Integer other = taxonomyService.withDescendants(PHONES).stream().filter(id -> !id.equals(smartphones))
                .filter(id -> !id.equals(taxonomyService.bySlug(PHONES).orElseThrow().getId())).findFirst().orElseThrow();
        item("Telefon " + word, Category.TELEFOANE_GADGETURI, smartphones, "500", null);
        item("Clasic " + word, Category.TELEFOANE_GADGETURI, other, "100", null);
        item("Fara " + word, Category.TELEFOANE_GADGETURI, null, "50", null);

        mockMvc.perform(get("/api/items/search").param("q", word).param("sub", SMARTPHONES))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.total").value(1))
                .andExpect(jsonPath("$.items[0].subcategoryId").value(smartphones))
                // the counts per subcategory ignore the subcategory filter itself
                .andExpect(jsonPath("$.subcategoryCounts['" + smartphones + "']").value(1))
                .andExpect(jsonPath("$.subcategoryCounts['" + other + "']").value(1));
        mockMvc.perform(get("/api/items/search").param("q", word).param("sub", PHONES))
                .andExpect(jsonPath("$.total").value(2));
        mockMvc.perform(get("/api/items/search").param("sub", "nu-exista")).andExpect(status().isBadRequest());
    }

    @Test
    void severalAuctionTypesAtOnce() throws Exception {
        item("Cumpara " + word, Category.DIVERSE, null, "100", "300");
        Item later = item("Programat " + word, Category.DIVERSE, null, "200", null);
        later.setStartTime(LocalDateTime.now().plusHours(3));
        itemRepository.save(later);
        Item dutch = item("Olandez " + word, Category.DIVERSE, null, "500", null);
        dutch.setAuctionType(AuctionType.DUTCH);
        dutch.setFloorPrice(new BigDecimal("100"));
        dutch.setPriceDrop(new BigDecimal("1"));
        itemRepository.save(dutch);

        mockMvc.perform(get("/api/items/search").param("q", word).param("type", "buy,soon"))
                .andExpect(jsonPath("$.total").value(2));
        mockMvc.perform(get("/api/items/search").param("q", word).param("type", "buy,soon,dutch"))
                .andExpect(jsonPath("$.total").value(3));
        mockMvc.perform(get("/api/items/search").param("q", word).param("type", "necunoscut"))
                .andExpect(jsonPath("$.total").value(3));
    }

    @Test
    void newListingGetsTheChosenOrAGuessedSubcategory() throws Exception {
        String token = "Bearer " + jwtService.generateToken(seller.getUsername());
        Integer smartphones = taxonomyService.bySlug(SMARTPHONES).orElseThrow().getId();
        Integer clothes = taxonomyService.tree().stream().filter(c -> c.code().equals("IMBRACAMINTE_INCALTAMINTE"))
                .findFirst().orElseThrow().groups().getFirst().children().getFirst().id();

        String guessed = create(token, "{\"name\": \"iPhone 13 Pro " + word + "\", \"startPrice\": 100, \"category\": \"TELEFOANE_GADGETURI\"}");
        assertThat((Integer) JsonPath.read(guessed, "$.subcategoryId")).isEqualTo(smartphones);

        String chosen = create(token, "{\"name\": \"Obiect " + word + "\", \"startPrice\": 100, \"category\": \"IMBRACAMINTE_INCALTAMINTE\", \"subcategoryId\": " + clothes + "}");
        assertThat((Integer) JsonPath.read(chosen, "$.subcategoryId")).isEqualTo(clothes);

        // A subcategory of another category is refused
        mockMvc.perform(post("/api/items").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"Gresit " + word + "\", \"startPrice\": 100, \"category\": \"TRANSPORT\", \"subcategoryId\": " + smartphones + "}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.eroare").value("Subcategoria aleasa nu face parte din categoria obiectului."));
    }

    private String create(String token, String json) throws Exception {
        return mockMvc.perform(post("/api/items").header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content(json))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
    }

    private Item item(String name, Category category, Integer subcategory, String price, String buyNow) {
        Item item = new Item();
        item.setName(name);
        item.setDescription("Descriere");
        item.setCategory(category);
        item.setSubcategoryId(subcategory);
        item.setStartPrice(new BigDecimal(price));
        item.setCurrentPrice(new BigDecimal(price));
        item.setBuyNowPrice(buyNow == null ? null : new BigDecimal(buyNow));
        item.setSeller(seller);
        item.setEndTime(LocalDateTime.now().plusDays(2));
        return itemRepository.save(item);
    }
}
