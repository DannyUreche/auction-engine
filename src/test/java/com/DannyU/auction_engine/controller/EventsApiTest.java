package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.service.AuctionEvent;
import com.DannyU.auction_engine.service.AuctionEventService;
import com.DannyU.auction_engine.service.JwtService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.math.BigDecimal;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Fluxul de evenimente in timp real (Server-Sent Events) de pe /api/events
@SpringBootTest
@AutoConfigureMockMvc
class EventsApiTest {

    @Autowired
    private MockMvc mockMvc;
    @Autowired
    private AuctionEventService auctionEventService;
    @Autowired
    private JwtService jwtService;

    @Test
    void notificationsAndMessagesReachOnlyTheirRecipient() throws Exception {
        MvcResult visitor = mockMvc.perform(get("/api/events")).andExpect(request().asyncStarted()).andReturn();
        MvcResult ana = mockMvc.perform(get("/api/events").param("me", jwtService.generateEventTicket("ana_sse")))
                .andExpect(request().asyncStarted()).andReturn();
        MvcResult bob = mockMvc.perform(get("/api/events").param("me", jwtService.generateEventTicket("bob_sse")))
                .andExpect(request().asyncStarted()).andReturn();
        // a login token is no event ticket: that stream stays public
        MvcResult loginToken = mockMvc.perform(get("/api/events").param("me", jwtService.generateToken("ana_sse")))
                .andExpect(request().asyncStarted()).andReturn();

        auctionEventService.onAuctionEvent(AuctionEvent.notification("ana_sse"));
        auctionEventService.onAuctionEvent(AuctionEvent.message(777, "ana_sse"));
        auctionEventService.onAuctionEvent(AuctionEvent.typing(777, "ana_sse"));
        // one thread sends everything in order: once this public event arrived, the ones before it were sent too
        auctionEventService.onAuctionEvent(AuctionEvent.deleted(778));
        for (MvcResult stream : List.of(visitor, ana, bob, loginToken)) {
            waitFor(stream, "\"itemId\":778");
        }

        assertThat(ana.getResponse().getContentAsString())
                .contains("event:notification").contains("event:message").contains("event:typing");
        for (MvcResult stream : List.of(visitor, bob, loginToken)) {
            assertThat(stream.getResponse().getContentAsString())
                    .doesNotContain("ana_sse").doesNotContain("event:notification").doesNotContain("event:message");
        }
    }

    private static void waitFor(MvcResult stream, String text) throws Exception {
        for (int i = 0; i < 100 && !stream.getResponse().getContentAsString().contains(text); i++) {
            Thread.sleep(20);
        }
        assertThat(stream.getResponse().getContentAsString()).contains(text);
    }

    @Test
    void browserulConectatPrimesteEvenimenteleFaraToken() throws Exception {
        MvcResult result = mockMvc.perform(get("/api/events"))
                .andExpect(status().isOk())
                .andExpect(request().asyncStarted())
                .andReturn();

        assertThat(result.getResponse().getContentType()).startsWith("text/event-stream");
        assertThat(result.getResponse().getContentAsString()).contains("event:connected");

        auctionEventService.onAuctionEvent(AuctionEvent.bid(12345, new BigDecimal("150.00"), "ion", "Ceas vechi", java.time.LocalDateTime.of(2026, 12, 20, 18, 30)));
        auctionEventService.onAuctionEvent(AuctionEvent.closed(12345, new BigDecimal("150.00"), "ion", "Ceas vechi"));

        // the events are sent by their own thread
        String body = result.getResponse().getContentAsString();
        for (int i = 0; i < 100 && !body.contains("event:closed"); i++) {
            Thread.sleep(20);
            body = result.getResponse().getContentAsString();
        }
        assertThat(body)
                .contains("event:bid")
                .contains("event:closed")
                .contains("\"itemId\":12345")
                .contains("\"username\":\"ion\"")
                // the item's name travels with bids and closings (the home page's live toasts show it)
                .contains("\"name\":\"Ceas vechi\"")
                // and the bid's end time (anti-sniping may move it), so the cards change without a new request
                .contains("\"endTime\":\"2026-12-20T18:30:00\"");
    }
}
