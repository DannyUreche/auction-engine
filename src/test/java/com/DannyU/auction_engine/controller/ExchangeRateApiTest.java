package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.entity.User;
import com.DannyU.auction_engine.repository.UserRepository;
import com.DannyU.auction_engine.service.ExchangeRateService;
import com.DannyU.auction_engine.service.JwtService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// The currency converter's data (parsers fed with shortened real answers of each source) and the user's country
// and language (registration, account settings)
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
class ExchangeRateApiTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private UserRepository userRepository;
    @Autowired
    private JwtService jwtService;
    @Autowired
    private ExchangeRateService exchangeRateService;

    @Test
    void centralBankFilesAreReadAsUnitsOfTheBaseCurrency() {
        ExchangeRateService.Source bnr = Parsers.bnr("""
                <?xml version="1.0" encoding="utf-8"?>
                <DataSet xmlns="https://www.bnr.ro/xsd"><Header><PublishingDate>2026-12-03</PublishingDate></Header><Body>
                <OrigCurrency>RON</OrigCurrency><Cube date="2026-12-03"><Rate currency="EUR">5.3421</Rate>
                <Rate currency="HUF" multiplier="100">1.4480</Rate><Rate currency="MDL">0.2653</Rate></Cube></Body></DataSet>""");
        assertThat(bnr.base()).isEqualTo("RON");
        assertThat(bnr.rates().get("EUR")).isEqualByComparingTo("5.3421");
        assertThat(bnr.rates().get("HUF")).isEqualByComparingTo("0.014480");
        assertThat(bnr.date()).hasToString("2026-12-03");

        ExchangeRateService.Source ecb = Parsers.ecb("""
                <?xml version="1.0" encoding="UTF-8"?>
                <gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
                <Cube><Cube time='2026-12-03'><Cube currency='USD' rate='1.0827'/><Cube currency='RON' rate='5.3420'/></Cube></Cube></gesmes:Envelope>""");
        // 1 RON in euro = 1 / 5.342
        assertThat(ecb.rates().get("RON")).isCloseTo(new BigDecimal("0.18720"), org.assertj.core.data.Offset.offset(new BigDecimal("0.00001")));
        assertThat(ecb.base()).isEqualTo("EUR");

        ExchangeRateService.Source bnm = Parsers.bnm("""
                <?xml version="1.0" encoding="UTF-8"?>
                <ValCurs Date="03.12.2026" name="Official exchange rate">
                <Valute ID="47"><NumCode>978</NumCode><CharCode>EUR</CharCode><Nominal>1</Nominal><Name>Euro</Name><Value>20.1357</Value></Valute>
                <Valute ID="1"><NumCode>392</NumCode><CharCode>JPY</CharCode><Nominal>100</Nominal><Name>Yen</Name><Value>11.6000</Value></Valute>
                </ValCurs>""");
        assertThat(bnm.rates().get("EUR")).isEqualByComparingTo("20.1357");
        assertThat(bnm.rates().get("JPY")).isEqualByComparingTo("0.116");

        ExchangeRateService.Source nbp = exchangeRateService.parseNbpForTest("""
                [{"table":"A","no":"235/A/NBP/2026","effectiveDate":"2026-12-03","rates":[{"currency":"dolar amerykanski","code":"USD","mid":4.1002}]}]""");
        assertThat(nbp.rates().get("USD")).isEqualByComparingTo("4.1002");
        assertThat(nbp.base()).isEqualTo("PLN");
    }

    @Test
    void bankBoardsKeepBuySellAndMid() {
        var banks = exchangeRateService.parseBanksForTest("""
                {"country":"ro","banks":[{"bank":"ingro","name":"ING Bank Romania","quote_ccy":"RON",
                "rates":[{"ccy":"USD","buy":4.8314,"sell":5.0538,"mid":4.9426},{"ccy":"EUR","buy":5.20,"sell":5.45,"mid":5.325}]}]}""", "ro");
        assertThat(banks).singleElement().satisfies(bank -> {
            assertThat(bank.id()).isEqualTo("bank:ingro");
            assertThat(bank.kind()).isEqualTo("BANK");
            assertThat(bank.rates().get("USD")).isEqualByComparingTo("4.9426");
            assertThat(bank.buy().get("EUR")).isEqualByComparingTo("5.20");
            assertThat(bank.sell().get("EUR")).isEqualByComparingTo("5.45");
            assertThat(bank.attribution()).isEqualTo("https://allratestoday.com");
        });
    }

    @Test
    void theRatesAndCountriesArePublic() throws Exception {
        mockMvc.perform(get("/api/fx"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.countries[0].code").value("RO"))
                .andExpect(jsonPath("$.countries[?(@.code == 'PL')].currency").value("PLN"))
                .andExpect(jsonPath("$.banks").value(false));
    }

    @Test
    void theCountryAndLanguageComeFromRegistrationAndSettings() throws Exception {
        String name = "tara_" + UUID.randomUUID().toString().substring(0, 6);
        mockMvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"username\": \"" + name + "\", \"email\": \"" + name + "@test.ro\", \"password\": \"parola123\", \"country\": \"PL\"}"))
                .andExpect(status().isOk());
        User user = userRepository.findByUsername(name).orElseThrow();
        assertThat(user.getCountry()).isEqualTo("PL");
        assertThat(user.getLanguage()).isEqualTo("en");
        String token = "Bearer " + jwtService.generateToken(name);
        mockMvc.perform(get("/api/users/me").header("Authorization", token))
                .andExpect(jsonPath("$.country").value("PL"))
                .andExpect(jsonPath("$.currency").value("PLN"));

        mockMvc.perform(put("/api/users/me/preferences").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"country\": \"MD\", \"language\": \"ro\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.currency").value("MDL"))
                .andExpect(jsonPath("$.language").value("ro"));
        mockMvc.perform(put("/api/users/me/preferences").header("Authorization", token).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"country\": \"XX\", \"language\": \"ro\"}"))
                .andExpect(status().isBadRequest());
    }

    // The static parsers are package-private in the service package
    static class Parsers {
        static ExchangeRateService.Source bnr(String xml) {
            return ExchangeRateService.parseBnrForTest(xml);
        }

        static ExchangeRateService.Source ecb(String xml) {
            return ExchangeRateService.parseEcbForTest(xml);
        }

        static ExchangeRateService.Source bnm(String xml) {
            return ExchangeRateService.parseBnmForTest(xml);
        }
    }
}
