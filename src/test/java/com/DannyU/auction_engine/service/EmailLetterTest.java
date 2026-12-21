package com.DannyU.auction_engine.service;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

// The site's email template: the same letter as plain text and as HTML in the chosen design, with user text escaped
class EmailLetterTest {

    private final EmailLetter letter = EmailLetter.to("ana")
            .kicker("CHITANTA DE VANZARE #12")
            .photo("/api/images/x.jpg")
            .stamp("ADJUDECAT")
            .title("Ceas <script>alert(1)</script>")
            .paragraph("Mesaj & detalii")
            .row("Cumparator", "ana")
            .total("Total", EmailLetter.money(new BigDecimal("4300")))
            .verified("3f9a61c2b07e4d18aa00bb11cc22dd33ee44ff5566778899aabbccdd9e55a2c0")
            .button("Vezi comanda", "https://site.ro/items/12");

    @Test
    void theTextVersionHasEverythingReadable() {
        assertThat(letter.text()).contains("Salut, ana!", "Ceas <script>", "Cumparator: ana", "Total: 4.300,00 RON",
                "Vezi comanda: https://site.ro/items/12", "-- \nLicitatii.live");
    }

    @Test
    void theHtmlVersionIsTheGlassReceiptWithEscapedUserText() {
        String html = letter.html("https://site.ro");
        assertThat(html)
                .contains("https://site.ro/icon-192.png", "https://site.ro/api/images/x.jpg?size=thumb", "ADJUDECAT", "4.300,00 RON")
                .contains("background:#ffd100", "background:#000000", "border:2px solid #ffffff", "Consolas")
                .contains("3f9a61c2 b07e4d18 ... 9e55a2c0")
                .contains("Ceas &lt;script&gt;alert(1)&lt;/script&gt;", "Mesaj &amp; detalii")
                .doesNotContain("<script>");
    }
}
