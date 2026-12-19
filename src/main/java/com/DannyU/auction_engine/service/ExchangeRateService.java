package com.DannyU.auction_engine.service;

import com.DannyU.auction_engine.entity.AppSetting;
import com.DannyU.auction_engine.repository.AppSettingRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.event.EventListener;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import tools.jackson.databind.json.JsonMapper;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.math.MathContext;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

// Exchange rates for the currency converter on the home page. The server fetches them and keeps the last good copy
// in app_settings ("fx:<source>"), so visitors never call the banks and a failed fetch keeps yesterday's rates.
//   - central banks, official and free: BNR (RON), National Bank of Moldova (MDL), Narodowy Bank Polski (PLN) and
//     the European Central Bank (EUR, also used for every other country): refreshed every 6 hours
//   - commercial banks in Romania (BT, ING, BCR, BRD, ...) through AllRatesToday, which reads the banks' public rate
//     boards; only with ALLRATESTODAY_API_KEY (free key, non-commercial use, a visible link to allratestoday.com
//     is required where the rates are shown); refreshed every 12 hours to stay inside the free quota
// Every source is stored as "units of its base currency for 1 unit of each currency", so any two currencies convert
// through the base. Outbound calls go only to the fixed URLs below.
@Service
@Slf4j
public class ExchangeRateService {

    public record Source(String id, String name, String kind, String country, String base, LocalDate date,
                         Map<String, BigDecimal> rates, Map<String, BigDecimal> buy, Map<String, BigDecimal> sell,
                         String attribution, LocalDateTime fetchedAt) {
    }

    static final String BNR = "https://curs.bnr.ro/nbrfxrates.xml"; // www.bnr.ro/nbrfxrates.xml now redirects to the home page
    static final String ECB = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
    static final String NBP = "https://api.nbp.pl/api/exchangerates/tables/A?format=json";
    static final String BNM = "https://www.bnm.md/en/official_exchange_rates?get_xml=1&date=";
    static final String BANKS = "https://allratestoday.com/api/v1/bank-rates/";
    static final String BANKS_ATTRIBUTION = "https://allratestoday.com";
    private static final Duration CENTRAL_TTL = Duration.ofHours(6);
    private static final Duration BANKS_TTL = Duration.ofHours(12);
    private static final List<String> BANK_COUNTRIES = List.of("ro");

    private final AppSettingRepository settingRepository;
    private final RestClient http = RestClient.builder()
            .requestFactory(com.DannyU.auction_engine.config.HttpClients.factory()).defaultHeader("User-Agent", "Licitatii.live currency converter").build();
    // BNR's certificate chains to certSIGN ROOT CA G2, which the JDK doesn't ship: this client trusts it too
    private final RestClient bnrHttp = bnrClient();
    private final JsonMapper json = JsonMapper.builder().findAndAddModules().build();
    private final Map<String, Source> sources = new ConcurrentHashMap<>();
    private final java.util.Set<String> unsaved = ConcurrentHashMap.newKeySet();
    private final boolean enabled;
    private final String banksKey;

    public ExchangeRateService(AppSettingRepository settingRepository,
                               @Value("${app.fx.enabled:true}") boolean enabled,
                               @Value("${app.fx.allratestoday-key:}") String banksKey) {
        this.settingRepository = settingRepository;
        this.enabled = enabled;
        this.banksKey = banksKey == null ? "" : banksKey.trim();
    }

    // The last good copies survive restarts (Render restarts on every deploy). Read once the database can be used
    // (DatabaseStartup): at startup, or when it answers again after starting without it, when the rates fetched
    // meanwhile are newer and stay.
    @EventListener(DatabaseStartup.Ready.class)
    @Order(0)
    public void loadStored() {
        List<AppSetting> settings;
        try {
            settings = settingRepository.findAll();
        } catch (RuntimeException e) {
            log.warn("Stored exchange rates not loaded: {}", e.getMessage());
            return;
        }
        for (AppSetting setting : settings) {
            if (setting.getKey().startsWith("fx:")) {
                try {
                    Source source = json.readValue(setting.getValue(), Source.class);
                    sources.putIfAbsent(source.id(), source);
                } catch (RuntimeException e) {
                    log.warn("Stored exchange rates {} unreadable: {}", setting.getKey(), e.getMessage());
                }
            }
        }
    }

    public boolean banksEnabled() {
        return !banksKey.isEmpty();
    }

    // Whether any rates are known (from the banks or from the copy kept in the database)
    public boolean hasRates() {
        return sources.values().stream().anyMatch(s -> !s.rates().isEmpty());
    }

    // Central banks first (by name), then the commercial banks
    public List<Source> all() {
        return sources.values().stream()
                .sorted(Comparator.comparing((Source s) -> !s.kind().equals("CENTRAL")).thenComparing(Source::name))
                .toList();
    }

    // Called by BackgroundJobs every 30 minutes; each source is fetched again only when its copy is older than its TTL.
    // Talks only to the banks (no database)
    public void refresh() {
        if (!enabled) {
            return;
        }
        refreshIfOld("bnr", CENTRAL_TTL, () -> parseBnr(bnrHttp.get().uri(BNR).retrieve().body(String.class)));
        refreshIfOld("ecb", CENTRAL_TTL, () -> parseEcb(get(ECB)));
        refreshIfOld("nbp", CENTRAL_TTL, () -> parseNbp(get(NBP)));
        String today = LocalDate.now(ZoneId.of("Europe/Chisinau")).format(DateTimeFormatter.ofPattern("dd.MM.yyyy"));
        refreshIfOld("bnm", CENTRAL_TTL, () -> parseBnm(get(BNM + today)));
        if (banksEnabled()) {
            for (String country : BANK_COUNTRIES) {
                Source marker = sources.get("banks:" + country);
                if (marker == null || marker.fetchedAt().isBefore(LocalDateTime.now().minus(BANKS_TTL))) {
                    try {
                        String body = http.get().uri(BANKS + country).header("Authorization", "Bearer " + banksKey)
                                .retrieve().body(String.class);
                        List<Source> banks = parseBanks(body, country);
                        banks.forEach(this::store);
                        // remembers when the country was fetched (not shown: it has no rates)
                        store(new Source("banks:" + country, "", "MARKER", country, "", LocalDate.now(), Map.of(), Map.of(), Map.of(), null, LocalDateTime.now()));
                    } catch (RuntimeException e) {
                        log.warn("Bank exchange rates for {} not refreshed: {}", country, e.getMessage());
                    }
                }
            }
        }
    }

    // amount in `from` -> `to` through BNR (else the ECB), like the converter in the browser; empty when a rate is missing
    public java.util.Optional<BigDecimal> convert(BigDecimal amount, String from, String to) {
        if (from.equals(to)) {
            return java.util.Optional.of(amount);
        }
        for (String id : List.of("bnr", "ecb")) {
            Source source = sources.get(id);
            if (source != null && source.rates().containsKey(from) && source.rates().containsKey(to)) {
                return java.util.Optional.of(amount.multiply(source.rates().get(from)).divide(source.rates().get(to), MathContext.DECIMAL64));
            }
        }
        return java.util.Optional.empty();
    }

    public List<Source> visible() {
        return all().stream().filter(s -> !s.kind().equals("MARKER")).toList();
    }

    private void refreshIfOld(String id, Duration ttl, java.util.function.Supplier<Source> fetch) {
        Source current = sources.get(id);
        if (current != null && current.fetchedAt().isAfter(LocalDateTime.now().minus(ttl))) {
            return;
        }
        try {
            Source fresh = fetch.get();
            if (!fresh.rates().isEmpty()) {
                store(fresh);
            }
        } catch (RuntimeException e) {
            log.warn("Exchange rates {} not refreshed: {}", id, e.getMessage());
        }
    }

    // Fetching needs no database: the new rates are kept in memory and written later by saveFetched()
    private void store(Source source) {
        sources.put(source.id(), source);
        unsaved.add(source.id());
    }

    public boolean hasUnsaved() {
        return !unsaved.isEmpty();
    }

    // Writes the rates fetched since the last call (BackgroundJobs calls it while visitors keep the database awake):
    // a write every few hours on its own woke the sleeping free database just for that. The copy is only a fallback
    // for a restart while the banks can't be reached, so a few hours' delay doesn't matter.
    public void saveFetched() {
        for (String id : List.copyOf(unsaved)) {
            unsaved.remove(id);
            Source source = sources.get(id);
            if (source == null) {
                continue;
            }
            AppSetting setting = new AppSetting();
            setting.setKey("fx:" + id);
            setting.setValue(json.writeValueAsString(source));
            try {
                settingRepository.save(setting);
            } catch (RuntimeException e) {
                unsaved.add(id);
                log.debug("Exchange rates {} not saved yet: {}", id, e.getMessage());
                return;
            }
        }
    }

    private String get(String url) {
        return http.get().uri(url).retrieve().body(String.class);
    }

    // ---------- Parsers (package-private for the tests) ----------

    // <Cube date="2026-12-03"><Rate currency="EUR">4.9765</Rate><Rate currency="HUF" multiplier="100">1.2551</Rate>
    static Source parseBnr(String xml) {
        Document doc = xml(xml);
        Element cube = (Element) doc.getElementsByTagName("Cube").item(0);
        Map<String, BigDecimal> rates = new LinkedHashMap<>();
        rates.put("RON", BigDecimal.ONE);
        NodeList list = doc.getElementsByTagName("Rate");
        for (int i = 0; i < list.getLength(); i++) {
            Element rate = (Element) list.item(i);
            BigDecimal multiplier = rate.hasAttribute("multiplier") ? new BigDecimal(rate.getAttribute("multiplier")) : BigDecimal.ONE;
            rates.put(rate.getAttribute("currency"), new BigDecimal(rate.getTextContent().trim()).divide(multiplier, MathContext.DECIMAL64));
        }
        return central("bnr", "Banca Nationala a Romaniei", "RO", "RON", LocalDate.parse(cube.getAttribute("date")), rates);
    }

    // <Cube time="2026-12-03"><Cube currency="USD" rate="1.0821"/> = units of the currency for 1 EUR
    static Source parseEcb(String xml) {
        Document doc = xml(xml);
        Map<String, BigDecimal> rates = new LinkedHashMap<>();
        rates.put("EUR", BigDecimal.ONE);
        LocalDate date = null;
        NodeList cubes = doc.getElementsByTagName("Cube");
        for (int i = 0; i < cubes.getLength(); i++) {
            Element cube = (Element) cubes.item(i);
            if (cube.hasAttribute("time")) {
                date = LocalDate.parse(cube.getAttribute("time"));
            }
            if (cube.hasAttribute("currency")) {
                rates.put(cube.getAttribute("currency"), BigDecimal.ONE.divide(new BigDecimal(cube.getAttribute("rate")), MathContext.DECIMAL64));
            }
        }
        return central("ecb", "Banca Centrala Europeana", "EU", "EUR", date, rates);
    }

    // [{"effectiveDate":"2026-12-03","rates":[{"code":"USD","mid":3.98}]}] = PLN for 1 unit
    @SuppressWarnings("unchecked")
    Source parseNbp(String body) {
        List<Map<String, Object>> tables = json.readValue(body, List.class);
        Map<String, Object> table = tables.getFirst();
        Map<String, BigDecimal> rates = new LinkedHashMap<>();
        rates.put("PLN", BigDecimal.ONE);
        for (Map<String, Object> row : (List<Map<String, Object>>) table.get("rates")) {
            rates.put(String.valueOf(row.get("code")), new BigDecimal(String.valueOf(row.get("mid"))));
        }
        return central("nbp", "Narodowy Bank Polski", "PL", "PLN", LocalDate.parse(String.valueOf(table.get("effectiveDate"))), rates);
    }

    // <ValCurs Date="03.12.2026"><Valute><CharCode>EUR</CharCode><Nominal>1</Nominal><Value>19.5300</Value>
    static Source parseBnm(String xml) {
        Document doc = xml(xml);
        Element root = doc.getDocumentElement();
        Map<String, BigDecimal> rates = new LinkedHashMap<>();
        rates.put("MDL", BigDecimal.ONE);
        NodeList list = doc.getElementsByTagName("Valute");
        for (int i = 0; i < list.getLength(); i++) {
            Element valute = (Element) list.item(i);
            BigDecimal nominal = new BigDecimal(text(valute, "Nominal"));
            rates.put(text(valute, "CharCode"), new BigDecimal(text(valute, "Value").replace(',', '.')).divide(nominal, MathContext.DECIMAL64));
        }
        return central("bnm", "Banca Nationala a Moldovei", "MD", "MDL",
                LocalDate.parse(root.getAttribute("Date"), DateTimeFormatter.ofPattern("dd.MM.yyyy")), rates);
    }

    // AllRatesToday country board: every bank with rows {ccy, buy, sell, mid}, prices in the country's currency.
    // Accepts the list under "banks" or "data", or a bare list (the shape of the country call isn't documented).
    @SuppressWarnings("unchecked")
    List<Source> parseBanks(String body, String country) {
        Object parsed = json.readValue(body, Object.class);
        List<Map<String, Object>> banks = parsed instanceof List<?> list ? (List<Map<String, Object>>) list
                : (List<Map<String, Object>>) ((Map<String, Object>) parsed).getOrDefault("banks",
                ((Map<String, Object>) parsed).getOrDefault("data", List.of()));
        List<Source> result = new ArrayList<>();
        for (Map<String, Object> bank : banks) {
            String quote = String.valueOf(bank.getOrDefault("quote_ccy", "RON"));
            Map<String, BigDecimal> mid = new LinkedHashMap<>(), buy = new LinkedHashMap<>(), sell = new LinkedHashMap<>();
            mid.put(quote, BigDecimal.ONE);
            for (Map<String, Object> row : (List<Map<String, Object>>) bank.getOrDefault("rates", List.of())) {
                String ccy = String.valueOf(row.get("ccy"));
                BigDecimal b = number(row.get("buy")), s = number(row.get("sell")), m = number(row.get("mid"));
                BigDecimal value = m != null ? m : s;
                if (value == null) continue;
                mid.put(ccy, value);
                if (b != null) buy.put(ccy, b);
                if (s != null) sell.put(ccy, s);
            }
            if (mid.size() > 1) {
                String id = String.valueOf(bank.get("bank"));
                result.add(new Source("bank:" + id, String.valueOf(bank.getOrDefault("name", id)), "BANK", country.toUpperCase(), quote,
                        LocalDate.now(), mid, buy, sell, BANKS_ATTRIBUTION, LocalDateTime.now()));
            }
        }
        return result;
    }

    // Entry points for ExchangeRateApiTest (it lives in the controller package)
    public static Source parseBnrForTest(String xml) {
        return parseBnr(xml);
    }

    public static Source parseEcbForTest(String xml) {
        return parseEcb(xml);
    }

    public static Source parseBnmForTest(String xml) {
        return parseBnm(xml);
    }

    public Source parseNbpForTest(String body) {
        return parseNbp(body);
    }

    public List<Source> parseBanksForTest(String body, String country) {
        return parseBanks(body, country);
    }

    // ---------- Helpers ----------

    private static Source central(String id, String name, String country, String base, LocalDate date, Map<String, BigDecimal> rates) {
        return new Source(id, name, "CENTRAL", country, base, date, rates, Map.of(), Map.of(), null, LocalDateTime.now());
    }

    private static BigDecimal number(Object value) {
        return value == null ? null : new BigDecimal(String.valueOf(value));
    }

    private static String text(Element parent, String tag) {
        return parent.getElementsByTagName(tag).item(0).getTextContent().trim();
    }

    // A missing or broken certificate must never stop the application (it did once: the PEM was git-ignored and the
    // service failed to start); without it the BNR call simply fails and the other banks still work
    private static RestClient bnrClient() {
        RestClient.Builder builder = RestClient.builder().defaultHeader("User-Agent", "Licitatii.live currency converter")
                .requestFactory(com.DannyU.auction_engine.config.HttpClients.factory());
        try {
            builder.requestFactory(com.DannyU.auction_engine.config.HttpClients.factory(
                    java.net.http.HttpClient.newBuilder().sslContext(withExtraRoot("fx/certsign-root-ca-g2.pem"))));
        } catch (RuntimeException e) {
            log.warn("BNR certificate not loaded, the BNR rates will not refresh: {}", e.getMessage());
        }
        return builder.build();
    }

    // The JDK's default roots plus one more from the classpath (PEM)
    static javax.net.ssl.SSLContext withExtraRoot(String resource) {
        try {
            java.security.KeyStore store = java.security.KeyStore.getInstance(java.security.KeyStore.getDefaultType());
            store.load(null, null);
            javax.net.ssl.TrustManagerFactory defaults = javax.net.ssl.TrustManagerFactory.getInstance(javax.net.ssl.TrustManagerFactory.getDefaultAlgorithm());
            defaults.init((java.security.KeyStore) null);
            int index = 0;
            for (javax.net.ssl.TrustManager manager : defaults.getTrustManagers()) {
                if (manager instanceof javax.net.ssl.X509TrustManager x509) {
                    for (java.security.cert.X509Certificate root : x509.getAcceptedIssuers()) {
                        store.setCertificateEntry("default-" + index++, root);
                    }
                }
            }
            try (var in = new org.springframework.core.io.ClassPathResource(resource).getInputStream()) {
                store.setCertificateEntry("extra", java.security.cert.CertificateFactory.getInstance("X.509").generateCertificate(in));
            }
            javax.net.ssl.TrustManagerFactory factory = javax.net.ssl.TrustManagerFactory.getInstance(javax.net.ssl.TrustManagerFactory.getDefaultAlgorithm());
            factory.init(store);
            javax.net.ssl.SSLContext context = javax.net.ssl.SSLContext.getInstance("TLS");
            context.init(null, factory.getTrustManagers(), null);
            return context;
        } catch (Exception e) {
            throw new IllegalStateException("Nu pot incarca certificatul " + resource, e);
        }
    }

    // XML from outside: no DTDs or external entities (XXE)
    private static Document xml(String body) {
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setExpandEntityReferences(false);
            return factory.newDocumentBuilder().parse(new ByteArrayInputStream(body.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        } catch (Exception e) {
            throw new IllegalStateException("Raspuns XML invalid: " + e.getMessage(), e);
        }
    }
}
