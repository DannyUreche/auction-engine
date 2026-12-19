package com.DannyU.auction_engine.controller;

import com.DannyU.auction_engine.service.AuctionEventService;
import com.DannyU.auction_engine.service.JwtService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

// Flux de evenimente in timp real (oferte noi, licitatii inchise). Public, ca si licitatiile.
// EventSource can't send the JWT: a signed-in tab passes the event ticket from /api/users/me as ?me=, and only then
// does the stream also carry that user's own pings (notification, message, typing, read).
@io.swagger.v3.oas.annotations.tags.Tag(name = "Evenimente live", description = "Flux Server-Sent Events cu ofertele, inchiderile si celelalte schimbari in timp real.")
@RestController
@RequestMapping("/api/events")
@RequiredArgsConstructor
public class EventController {

    private final AuctionEventService auctionEventService;
    private final JwtService jwtService;

    @io.swagger.v3.oas.annotations.Operation(summary = "Flux de evenimente live (text/event-stream)")
    @GetMapping(produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter subscribe(@io.swagger.v3.oas.annotations.Parameter(description = "eventTicket din /api/users/me: adauga notificarile si mesajele tale")
                                @RequestParam(name = "me", required = false) String ticket,
                                jakarta.servlet.http.HttpServletRequest request) {
        return auctionEventService.subscribe(jwtService.usernameFromEventTicket(ticket),
                com.DannyU.auction_engine.config.ClientIp.cloudflare(request));
    }
}
