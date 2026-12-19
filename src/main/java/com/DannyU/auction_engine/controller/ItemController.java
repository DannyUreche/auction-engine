package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.Item;
import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.BidRepository;
import com.DannyU.auction_engine.repository.ItemRepository;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.entity.Bid;
import com.DannyU.auction_engine.entity.AuctionType;
import com.DannyU.auction_engine.entity.Category;
import com.DannyU.auction_engine.entity.Counties;
import com.DannyU.auction_engine.entity.Delivery;
import com.DannyU.auction_engine.service.AlertService;
import com.DannyU.auction_engine.service.AttributeService;
import com.DannyU.auction_engine.service.FeaturedService;
import com.DannyU.auction_engine.service.PriceEstimateService;
import com.DannyU.auction_engine.service.BidService;
import com.DannyU.auction_engine.service.ImageStorageService;
import com.DannyU.auction_engine.service.ItemSearchService;
import com.DannyU.auction_engine.service.SearchCache;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

@io.swagger.v3.oas.annotations.tags.Tag(name = "Obiecte", description = "Licitatiile: cautare, detalii, creare si editare, poze, Cumpara acum, estimari de pret.")
@RestController
@RequestMapping("/api/items")
@RequiredArgsConstructor
public class ItemController {

    // A listing's description is stored twice (the text and the search document with its index) and sent with every list
    // that shows the listing: without a limit one seller could fill the 1 GB database in days
    public static final int MAX_DESCRIPTION = 5000;
    // At most 30 days (the form offers up to 7): a listing that never ended would keep its leader's money reserved
    public static final int MAX_DURATION_MINUTES = 30 * 24 * 60;
    // Like the search: page * size must stay an int (a page far past the end gave a 500)
    private static final int MAX_PAGE = 100_000;

    private final ItemRepository itemRepository;
    private final UserRepository userRepository;
    private final ImageStorageService imageStorageService;
    private final BidService bidService;
    private final BidRepository bidRepository;
    private final ItemSearchService itemSearchService;
    private final SearchCache searchCache;
    private final com.DannyU.auction_engine.service.DbEconomy dbEconomy;
    private final AlertService alertService;
    private final FeaturedService featuredService;
    private final PriceEstimateService priceEstimateService;
    private final com.DannyU.auction_engine.service.SellerAdviceService sellerAdviceService;
    private final com.DannyU.auction_engine.service.PricePredictionService pricePredictionService;
    private final com.DannyU.auction_engine.service.CampaignService campaignService;
    private final com.DannyU.auction_engine.service.TaxonomyService taxonomyService;
    private final AttributeService attributeService;
    private final com.DannyU.auction_engine.service.UploadLimiter uploadLimiter;
    private final com.DannyU.auction_engine.service.AccountLimits accountLimits;

    // "Cumpara acum": utilizatorul logat plateste pretul fix si castiga imediat
    @io.swagger.v3.oas.annotations.Operation(summary = "Cumpara acum (sau la pretul curent, la licitatia olandeza)")
    @PostMapping("/{id}/buy-now")
    public Bid buyNow(@PathVariable Integer id, Authentication authentication) {
        return bidService.buyNow(id, authentication.getName());
    }

    // ---------- Pozele obiectului (maxim Item.MAX_IMAGES) - le poate schimba doar vanzatorul ----------

    // Adauga o poza la sfarsitul listei (prima poza adaugata devine poza principala)
    @io.swagger.v3.oas.annotations.Operation(summary = "Adauga o poza (multipart, camp \"image\")")
    @PostMapping(value = "/{id}/images", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Item addImage(@PathVariable Integer id,
                         @RequestParam("image") MultipartFile image,
                         Authentication authentication) {
        Item item = findOwnItem(id, authentication);
        requireActive(item);
        if (item.getImageFilenames().size() >= Item.MAX_IMAGES) {
            throw new IllegalArgumentException("Un obiect poate avea maxim " + Item.MAX_IMAGES + " poze!");
        }
        uploadLimiter.check(authentication.getName(), image.getSize());
        // The first photo is the main one: the AI moderation looks at the listing again with it
        if (item.getImageFilenames().isEmpty()) {
            item.setAiChecked(false);
        }
        item.getImageFilenames().add(imageStorageService.store(image));
        Item saved = itemRepository.save(item);
        // a photo list change alone isn't an update of the item row
        SearchCache.listingsChanged();
        return saved;
    }

    // Sterge o poza (filename = ultima parte din imageUrl, ex: 3f2a...c1.jpg)
    @io.swagger.v3.oas.annotations.Operation(summary = "Sterge o poza")
    @DeleteMapping("/{id}/images/{filename}")
    public Item deleteImage(@PathVariable Integer id, @PathVariable String filename, Authentication authentication) {
        Item item = findOwnItem(id, authentication);
        requireActive(item);
        // the bidders bid on what the photos showed: once someone bid, photos can be added but not taken away
        if (bidRepository.countByItemId(id) > 0) {
            throw new IllegalArgumentException("Obiectul are deja oferte: poti adauga poze, dar nu le mai poti sterge!");
        }
        if (!item.getImageFilenames().remove(filename)) {
            throw new IllegalArgumentException("Poza nu a fost gasita!");
        }
        Item saved = itemRepository.saveAndFlush(item);
        SearchCache.listingsChanged();
        // Imaginea se sterge abia dupa ce obiectul nu o mai foloseste (cheie straina)
        imageStorageService.delete(filename);
        return saved;
    }

    // Muta poza pe primul loc: devine poza principala, afisata pe card
    @io.swagger.v3.oas.annotations.Operation(summary = "Alege poza principala")
    @PostMapping("/{id}/images/{filename}/main")
    public Item setMainImage(@PathVariable Integer id, @PathVariable String filename, Authentication authentication) {
        Item item = findOwnItem(id, authentication);
        requireActive(item);
        if (!item.getImageFilenames().remove(filename)) {
            throw new IllegalArgumentException("Poza nu a fost gasita!");
        }
        item.getImageFilenames().addFirst(filename);
        Item saved = itemRepository.save(item);
        SearchCache.listingsChanged();
        return saved;
    }

    // After the end the photos are what the buyer paid for (and what a dispute looks at): they stay as they are
    private static void requireActive(Item item) {
        if (!Boolean.TRUE.equals(item.getActive())) {
            throw new IllegalArgumentException("Licitatia s-a incheiat, pozele nu mai pot fi schimbate!");
        }
    }

    private Item findOwnItem(Integer id, Authentication authentication) {
        Item item = itemRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Obiectul nu a fost gasit!"));
        if (!item.getSeller().getUsername().equals(authentication.getName())) {
            throw new IllegalArgumentException("Doar vanzatorul poate schimba pozele obiectului!");
        }
        return item;
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Toate obiectele, pe pagini (cele mai noi primele, maxim 100)")
    // Paged (it used to return every item ever listed: close to 1 MB with the demo data, and unbounded)
    @GetMapping
    public List<Item> getAllItems(@RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "50") int size) {
        dbEconomy.heavyRead();
        return itemRepository.findAll(org.springframework.data.domain.PageRequest.of(Math.min(Math.max(0, page), MAX_PAGE), Math.max(1, Math.min(100, size)),
                org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "id"))).getContent();
    }

    // Dupa vanzare, vanzatorul si castigatorul isi vad unul altuia datele de contact (si nimeni altcineva)
    @io.swagger.v3.oas.annotations.Operation(summary = "Emailul celeilalte parti dupa vanzare")
    @GetMapping("/{id}/contact")
    public Contact getContact(@PathVariable Integer id, Authentication authentication) {
        Item item = itemRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Obiectul nu a fost gasit!"));
        if (item.getActive() || item.getWinner() == null) {
            throw new IllegalArgumentException("Datele de contact apar doar dupa ce obiectul a fost vandut!");
        }
        String me = authentication.getName();
        if (me.equals(item.getSeller().getUsername())) {
            return new Contact("castigator", item.getWinner().getUsername(), item.getWinner().getEmail());
        }
        if (me.equals(item.getWinner().getUsername())) {
            return new Contact("vanzator", item.getSeller().getUsername(), item.getSeller().getEmail());
        }
        throw new IllegalArgumentException("Doar vanzatorul si castigatorul pot vedea datele de contact!");
    }

    // role = cine este cealalta persoana fata de utilizatorul logat
    public record Contact(String role, String username, String email) {
    }

    // Search with filters and pages, done on the server (the home page list). Public.
    // sub: subcategory slug (a group includes its subcategories); type: one or more of buy | dutch | today | soon,
    // comma separated; sort: ending (default) | price-asc | price-desc | newest | oldest.
    // With sub, the characteristics of that group / subcategory filter too: a.<key>=v1,v2 (any of the values) for list
    // characteristics, a.<key>.min / a.<key>.max for numbers; unknown keys and values are ignored.
    @io.swagger.v3.oas.annotations.Operation(summary = "Cautare cu filtre, sortare si pagini",
            description = "Cu `sub`, si dupa caracteristici: `a.<cheie>=v1,v2` (liste) si `a.<cheie>.min` / `a.<cheie>.max` (numere), "
                    + "cheile din GET /api/categories/attributes. Raspunsul are atunci `attributeCounts` (cate anunturi are fiecare valoare).")
    @GetMapping("/search")
    public ItemSearchService.Page search(@RequestParam(required = false) String q,
                                         @RequestParam(required = false) String cat,
                                         @RequestParam(required = false) String sub,
                                         @RequestParam(required = false) String county,
                                         @RequestParam(required = false) BigDecimal min,
                                         @RequestParam(required = false) BigDecimal max,
                                         @RequestParam(required = false) String type,
                                         @RequestParam(required = false) String sort,
                                         @RequestParam(defaultValue = "0") int page,
                                         @RequestParam(defaultValue = "12") int size,
                                         @io.swagger.v3.oas.annotations.Parameter(hidden = true)
                                         @RequestParam java.util.Map<String, String> params) {
        // the same list for every visitor: kept a short while and emptied by any change to a listing (SearchCache)
        return searchCache.get(params, () -> {
            dbEconomy.heavyRead();
            ItemSearchService.Request request = itemSearchService.parse(params);
            return itemSearchService.search(request.filters(), page, size, request.countKeys());
        });
    }

    // What similar items sold for (public); 204 when there are not enough sales to compare
    @io.swagger.v3.oas.annotations.Operation(summary = "Cat s-au vandut obiecte asemanatoare")
    @GetMapping("/{id}/price-estimate")
    public org.springframework.http.ResponseEntity<PriceEstimateService.Estimate> priceEstimate(@PathVariable Integer id) {
        dbEconomy.heavyRead(); // reads up to 200 sales; the card hides itself when refused
        return priceEstimateService.estimate(id).map(org.springframework.http.ResponseEntity::ok)
                .orElse(org.springframework.http.ResponseEntity.noContent().build());
    }

    // Forecast of the final price of a running classic auction (public); 204 without enough comparable sales
    @io.swagger.v3.oas.annotations.Operation(summary = "Predictia pretului final pentru o licitatie in desfasurare")
    @GetMapping("/{id}/price-prediction")
    public org.springframework.http.ResponseEntity<com.DannyU.auction_engine.service.PricePredictionService.Prediction> pricePrediction(@PathVariable Integer id) {
        dbEconomy.heavyRead(); // reads up to 300 sales
        return pricePredictionService.predict(id).map(org.springframework.http.ResponseEntity::ok)
                .orElse(org.springframework.http.ResponseEntity.noContent().build());
    }

    // Sell form advice: similar sales, monthly price history and what sells in the category (public, aggregated)
    @io.swagger.v3.oas.annotations.Operation(summary = "Istoric preturi si sfaturi pentru un anunt nou")
    @GetMapping("/price-advice")
    public com.DannyU.auction_engine.service.SellerAdviceService.Advice priceAdvice(@RequestParam(required = false) String name,
                                                                                   @RequestParam String category) {
        Category parsed;
        try {
            parsed = Category.valueOf(category);
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Categorie necunoscuta: " + category);
        }
        dbEconomy.heavyRead(); // the estimate plus six aggregate queries
        return sellerAdviceService.advice(name, parsed);
    }

    // "Licitatia saptamanii" for the home page (public); 204 when there is no running auction
    @io.swagger.v3.oas.annotations.Operation(summary = "Licitatia saptamanii")
    @GetMapping("/featured")
    public org.springframework.http.ResponseEntity<FeaturedService.Featured> featured() {
        return featuredService.current().map(org.springframework.http.ResponseEntity::ok)
                .orElse(org.springframework.http.ResponseEntity.noContent().build());
    }

    // All counties with how many active auctions each has (public; the county filter)
    @io.swagger.v3.oas.annotations.Operation(summary = "Numarul de licitatii active pe judete")
    @GetMapping("/counties")
    public List<ItemSearchService.CountyCount> counties() {
        // Asked on every home page visit: from the search cache, so a visit whose lists are cached too doesn't wake
        // the database just for the map
        return searchCache.value("counties", itemSearchService::counties);
    }

    // Doar licitatiile inca deschise
    @io.swagger.v3.oas.annotations.Operation(summary = "Licitatiile active, pe pagini (cele care se termina primele, maxim 200)")
    // Paged, ending soonest first (the home page uses /search; this stays for API clients)
    @GetMapping("/active")
    public List<Item> getActiveItems(@RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "100") int size,
                                     @RequestHeader(value = "User-Agent", required = false) String userAgent) {
        // Render's health checker ("Render/1.0", every few seconds) used to be pointed here; if a dashboard still is,
        // it gets an empty answer instead of 100 listings out of the database each time
        if (userAgent != null && userAgent.startsWith("Render/")) {
            return List.of();
        }
        dbEconomy.heavyRead();
        return itemRepository.findByActiveTrue(org.springframework.data.domain.PageRequest.of(Math.min(Math.max(0, page), MAX_PAGE), Math.max(1, Math.min(200, size)),
                org.springframework.data.domain.Sort.by("endTime"))).getContent();
    }

    // The item page shows 6 of the seller's other listings: it asked for the seller's whole public profile (every
    // listing they ever had, ~100 KB out of the database for a big seller) on every visit
    @io.swagger.v3.oas.annotations.Operation(summary = "Licitatiile active ale unui vanzator, cele mai noi primele (maxim 24)")
    // (a query parameter, not a path segment: /by-seller/order would collide with /{id}/order)
    @GetMapping("/by-seller")
    public List<Item> getSellerItems(@RequestParam String username, @RequestParam(defaultValue = "7") int size) {
        dbEconomy.heavyRead();
        return itemRepository.findBySellerUsernameAndActiveTrueOrderByIdDesc(username,
                org.springframework.data.domain.PageRequest.of(0, Math.max(1, Math.min(24, size))));
    }

    // Obiectele puse la licitatie de utilizatorul logat
    @io.swagger.v3.oas.annotations.Operation(summary = "Obiectele mele")
    @GetMapping("/my")
    public List<Item> getMyItems(Authentication authentication) {
        return itemRepository.findBySellerUsernameOrderByIdDesc(authentication.getName());
    }

    // Obiectele castigate de utilizatorul logat
    @io.swagger.v3.oas.annotations.Operation(summary = "Obiectele castigate de mine")
    @GetMapping("/won")
    public List<Item> getWonItems(Authentication authentication) {
        return itemRepository.findByWinnerUsernameOrderByEndTimeDesc(authentication.getName());
    }

    // Detaliile unui singur obiect
    @io.swagger.v3.oas.annotations.Operation(summary = "Detaliile unui obiect")
    @GetMapping("/{id}")
    public Item getItem(@PathVariable Integer id) {
        return itemRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Obiectul nu a fost gasit!"));
    }

    @io.swagger.v3.oas.annotations.Operation(summary = "Pune un obiect la licitatie")
    @PostMapping
    public Item createItem(@Valid @RequestBody ItemRequest request, Authentication authentication) {
        // a script could otherwise flood the listings (and the home page) from one account
        accountLimits.check("listing", authentication.getName(), 30, 100,
                "Ai pus foarte multe anunturi in ultima vreme. Incearca din nou mai tarziu.");
        // Luam utilizatorul logat direct din JWT
        User seller = userRepository.findByUsername(authentication.getName())
                .orElseThrow(() -> new IllegalArgumentException("Vanzatorul nu exista!"));

        Item newItem = new Item();
        newItem.setName(request.getName());
        newItem.setDescription(request.getDescription());
        newItem.setStartPrice(request.getStartPrice());
        newItem.setCurrentPrice(request.getStartPrice());
        newItem.setSeller(seller);

        // Pretul "Cumpara acum" (optional) trebuie sa fie peste pretul de pornire
        if (request.getBuyNowPrice() != null && request.getBuyNowPrice().compareTo(request.getStartPrice()) <= 0) {
            throw new IllegalArgumentException("Pretul \"Cumpara acum\" trebuie sa fie mai mare decat pretul de pornire!");
        }
        newItem.setBuyNowPrice(request.getBuyNowPrice());

        // The category is optional: "Diverse" by default
        newItem.setCategory(request.getCategory() != null ? request.getCategory() : Category.DIVERSE);
        newItem.setSubcategoryId(subcategoryFor(newItem.getCategory(), request.getSubcategoryId(), request.getName()));
        newItem.setAttributeValues(new java.util.ArrayList<>(attributesFor(newItem, request.getAttributes(), null)));
        newItem.setCounty(Counties.canonical(request.getCounty()));
        newItem.setDelivery(request.getDelivery() != null ? request.getDelivery() : Delivery.BOTH);

        // Scheduled start (optional): between 1 minute and 30 days from now
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime start = request.getStartTime();
        if (start != null) {
            if (start.isBefore(now.plusMinutes(1)) || start.isAfter(now.plusDays(30))) {
                throw new IllegalArgumentException("Inceputul licitatiei trebuie sa fie intre 1 minut si 30 de zile de acum!");
            }
            newItem.setStartTime(start);
            newItem.setStartNotified(false);
        }

        // Dutch auction: the price drops every minute from the start price down to the floor price
        if (request.getAuctionType() == AuctionType.DUTCH) {
            if (request.getFloorPrice() == null || request.getPriceDrop() == null) {
                throw new IllegalArgumentException("Pentru licitatia olandeza completeaza pretul minim si scaderea pe minut!");
            }
            if (request.getFloorPrice().compareTo(request.getStartPrice()) >= 0) {
                throw new IllegalArgumentException("Pretul minim trebuie sa fie mai mic decat pretul de pornire!");
            }
            newItem.setAuctionType(AuctionType.DUTCH);
            newItem.setFloorPrice(request.getFloorPrice());
            newItem.setPriceDrop(request.getPriceDrop());
            newItem.setBuyNowPrice(null);
            if (start == null) {
                newItem.setStartTime(now);
            }
        }

        // Durata este optionala: implicit 60 de minute (counted from the start)
        int minutes = request.getDurationInMinutes() != null ? request.getDurationInMinutes() : 60;
        newItem.setEndTime((start != null ? start : now).plusMinutes(minutes));

        newItem.setAiChecked(false); // checked by the AI moderation in the background
        Item saved = itemRepository.save(newItem);
        if (saved.isStarted()) {
            alertService.auctionOpened(saved);
        }
        return saved;
    }

    // Editarea obiectului de catre vanzator: doar cat timp licitatia e deschisa si nu exista oferte
    // (dupa prima oferta, cei care liciteaza trebuie sa poata avea incredere in ce au vazut)
    @io.swagger.v3.oas.annotations.Operation(summary = "Editeaza un obiect (doar fara oferte)")
    @PutMapping("/{id}")
    public Item updateItem(@PathVariable Integer id, @Valid @RequestBody ItemUpdateRequest request,
                           Authentication authentication) {
        Item item = itemRepository.findById(id)
                .orElseThrow(() -> new IllegalArgumentException("Obiectul nu a fost gasit!"));
        if (!item.getSeller().getUsername().equals(authentication.getName())) {
            throw new IllegalArgumentException("Doar vanzatorul poate modifica obiectul!");
        }
        if (!item.getActive()) {
            throw new IllegalArgumentException("Licitatia s-a incheiat, obiectul nu mai poate fi modificat!");
        }
        if (bidRepository.countByItemId(id) > 0) {
            throw new IllegalArgumentException("Obiectul are deja oferte si nu mai poate fi modificat!");
        }
        if (item.getAuctionType() == AuctionType.DUTCH) {
            throw new IllegalArgumentException("Licitatiile olandeze nu se pot modifica!");
        }
        campaignService.checkEditable(id);
        if (request.getBuyNowPrice() != null && request.getBuyNowPrice().compareTo(request.getStartPrice()) <= 0) {
            throw new IllegalArgumentException("Pretul \"Cumpara acum\" trebuie sa fie mai mare decat pretul de pornire!");
        }

        item.setName(request.getName());
        item.setDescription(request.getDescription());
        item.setCategory(request.getCategory() != null ? request.getCategory() : Category.DIVERSE);
        item.setSubcategoryId(subcategoryFor(item.getCategory(), request.getSubcategoryId(), request.getName()));
        List<com.DannyU.auction_engine.entity.ItemAttribute> attributes = attributesFor(item, request.getAttributes(), item.getAttributeValues());
        item.getAttributeValues().clear();
        item.getAttributeValues().addAll(attributes);
        item.setCounty(Counties.canonical(request.getCounty()));
        item.setDelivery(request.getDelivery() != null ? request.getDelivery() : Delivery.BOTH);
        item.setStartPrice(request.getStartPrice());
        // Fara oferte, pretul curent este chiar pretul de pornire
        item.setCurrentPrice(request.getStartPrice());
        item.setAiChecked(false); // the edited text is checked again
        item.setBuyNowPrice(request.getBuyNowPrice());
        return itemRepository.save(item);
    }

    // What the seller filled in (checked); none at all: on create a guess from the name and description, on edit the
    // characteristics the listing had that still fit its (maybe new) subcategory
    private List<com.DannyU.auction_engine.entity.ItemAttribute> attributesFor(Item item, java.util.Map<String, String> input,
                                                                             List<com.DannyU.auction_engine.entity.ItemAttribute> current) {
        if (input != null) {
            return attributeService.check(item.getSubcategoryId(), input);
        }
        return current == null
                ? attributeService.guess(item.getSubcategoryId(), item.getName(), item.getDescription())
                : List.copyOf(attributeService.keepValid(item.getSubcategoryId(), current));
    }

    // The chosen subcategory (checked against the category) or, when none was chosen, a guess from the name
    private Integer subcategoryFor(Category category, Integer chosen, String name) {
        Integer checked = taxonomyService.check(category, chosen);
        return checked != null ? checked : taxonomyService.guess(category, name);
    }

    // Aceleasi campuri ca la creare, fara durata (data de incheiere nu se schimba)
    @Data
    public static class ItemUpdateRequest {

        @NotBlank(message = "Numele obiectului este obligatoriu!")
        @Size(max = 100, message = "Numele obiectului poate avea maxim 100 de caractere!")
        @io.swagger.v3.oas.annotations.media.Schema(example = "Ceas de buzunar Molnija")
        private String name;

        @io.swagger.v3.oas.annotations.media.Schema(example = "Functioneaza, are o zgarietura pe capac.")
        @Size(max = MAX_DESCRIPTION, message = "Descrierea poate avea maxim " + MAX_DESCRIPTION + " de caractere!")
        private String description;

        @NotNull(message = "Pretul de pornire este obligatoriu!")
        @Positive(message = "Pretul de pornire trebuie sa fie mai mare decat 0!")
        @Digits(integer = 8, fraction = 2, message = "Pretul poate avea maxim 8 cifre si 2 zecimale!")
        @io.swagger.v3.oas.annotations.media.Schema(example = "100.00")
        private BigDecimal startPrice;

        private Category category;

        // Optional: a subcategory id from GET /api/categories/tree, of the same category
        private Integer subcategoryId;

        // Optional characteristics {key: value} from GET /api/categories/attributes; missing = keep the current ones
        @io.swagger.v3.oas.annotations.media.Schema(example = "{\"stare\": \"Folosit\"}")
        private java.util.Map<String, String> attributes;

        @Positive(message = "Pretul \"Cumpara acum\" trebuie sa fie mai mare decat 0!")
        @Digits(integer = 8, fraction = 2, message = "Pretul poate avea maxim 8 cifre si 2 zecimale!")
        @io.swagger.v3.oas.annotations.media.Schema(example = "450.00", description = "optional; mai mare decat pretul de pornire")
        private BigDecimal buyNowPrice;

        // One of the 41 counties or Bucuresti (any case, with or without diacritics); empty = not given
        @io.swagger.v3.oas.annotations.media.Schema(example = "Cluj", description = "optional; unul din cele 41 de judete sau Bucuresti")
        private String county;

        // COURIER, PICKUP or BOTH (default)
        private Delivery delivery;
    }

    @Data
    public static class ItemRequest {

        @NotBlank(message = "Numele obiectului este obligatoriu!")
        @Size(max = 100, message = "Numele obiectului poate avea maxim 100 de caractere!")
        private String name;

        @Size(max = MAX_DESCRIPTION, message = "Descrierea poate avea maxim " + MAX_DESCRIPTION + " de caractere!")
        private String description;

        @NotNull(message = "Pretul de pornire este obligatoriu!")
        @Positive(message = "Pretul de pornire trebuie sa fie mai mare decat 0!")
        @Digits(integer = 8, fraction = 2, message = "Pretul poate avea maxim 8 cifre si 2 zecimale!")
        private BigDecimal startPrice;

        @Positive(message = "Durata licitatiei trebuie sa fie de cel putin un minut!")
        @Max(value = MAX_DURATION_MINUTES, message = "Licitatia poate dura cel mult 30 de zile!")
        @io.swagger.v3.oas.annotations.media.Schema(example = "1440", description = "durata in minute (implicit 60, maxim 43200 = 30 de zile)")
        private Integer durationInMinutes;

        // One of the Category values (e.g. "TELEFOANE_GADGETURI"); missing = "DIVERSE"
        private Category category;

        // Optional: a subcategory id from GET /api/categories/tree, of the same category; missing = guessed from the name
        private Integer subcategoryId;

        // Optional characteristics {key: value} from GET /api/categories/attributes; missing = guessed from the text
        @io.swagger.v3.oas.annotations.media.Schema(example = "{\"memorie\": \"128 GB\", \"stare\": \"Foarte buna\"}")
        private java.util.Map<String, String> attributes;

        // Optional: cine plateste acest pret castiga imediat
        @Positive(message = "Pretul \"Cumpara acum\" trebuie sa fie mai mare decat 0!")
        @Digits(integer = 8, fraction = 2, message = "Pretul poate avea maxim 8 cifre si 2 zecimale!")
        private BigDecimal buyNowPrice;

        // One of the 41 counties or Bucuresti (any case, with or without diacritics); empty = not given
        private String county;

        // COURIER, PICKUP or BOTH (default)
        private Delivery delivery;

        // Optional: when bidding opens (UTC); missing = right away
        private LocalDateTime startTime;

        // ENGLISH (default) or DUTCH
        private AuctionType auctionType;

        // Dutch auction only
        @Positive(message = "Pretul minim trebuie sa fie mai mare decat 0!")
        @Digits(integer = 8, fraction = 2, message = "Pretul poate avea maxim 8 cifre si 2 zecimale!")
        private BigDecimal floorPrice;

        @Positive(message = "Scaderea pe minut trebuie sa fie mai mare decat 0!")
        @Digits(integer = 8, fraction = 2, message = "Pretul poate avea maxim 8 cifre si 2 zecimale!")
        private BigDecimal priceDrop;
    }
}