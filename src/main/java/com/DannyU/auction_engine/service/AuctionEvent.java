package com.DannyU.auction_engine.service;

import java.math.BigDecimal;

/**
 * Ceva s-a schimbat la o licitatie si browserele conectate trebuie anuntate.
 *
 * @param type     "bid" (oferta noua), "closed" (licitatie inchisa), "deleted" (obiect sters de admin)
 *                 "notification" (utilizatorul username are o notificare noua; itemId e null)
 *                 sau "message" (mesaj nou in chat-ul obiectului itemId pentru utilizatorul username)
 * @param itemId   obiectul afectat
 * @param amount   suma ofertei / pretul final
 * @param username cine a licitat / cine a castigat (null daca licitatia s-a inchis fara oferte)
 */
public record AuctionEvent(String type, Integer itemId, BigDecimal amount, String username,
                           @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL) String name,
                           @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL) java.time.LocalDateTime endTime) {

    // name = the item's name, on bids and closings only: the home page's live toasts show it without asking the
    // server for the whole listing (one request per listing and open tab).
    // endTime = when the auction ends after this bid (anti-sniping may have moved it): list pages update their cards
    // from the event instead of asking for the whole list again.
    public AuctionEvent(String type, Integer itemId, BigDecimal amount, String username) {
        this(type, itemId, amount, username, null, null);
    }

    public static AuctionEvent bid(Integer itemId, BigDecimal amount, String username, String name, java.time.LocalDateTime endTime) {
        return new AuctionEvent("bid", itemId, amount, username, name, endTime);
    }

    public static AuctionEvent closed(Integer itemId, BigDecimal finalPrice, String winnerUsername, String name) {
        return new AuctionEvent("closed", itemId, finalPrice, winnerUsername, name, null);
    }

    // Obiectul a fost sters de un administrator
    public static AuctionEvent deleted(Integer itemId) {
        return new AuctionEvent("deleted", itemId, null, null);
    }

    // Utilizatorul are o notificare noua (browserul lui isi reincarca lista)
    public static AuctionEvent notification(String username) {
        return new AuctionEvent("notification", null, null, username);
    }

    // An item changed without a bid (a scheduled auction started, a Dutch price dropped): browsers reload it
    public static AuctionEvent update(Integer itemId, BigDecimal price) {
        return new AuctionEvent("update", itemId, price, null);
    }

    // New message in the public live chat of an item (no text: browsers reload the comments)
    public static AuctionEvent comment(Integer itemId, String author) {
        return new AuctionEvent("comment", itemId, null, author);
    }

    // Mesaj nou in chat pentru destinatar (fara text: browserul lui isi cere mesajele)
    public static AuctionEvent message(Integer itemId, String recipientUsername) {
        return new AuctionEvent("message", itemId, null, recipientUsername);
    }

    // The other chat participant is typing (sent to the recipient; nothing stored)
    public static AuctionEvent typing(Integer itemId, String recipientUsername) {
        return new AuctionEvent("typing", itemId, null, recipientUsername);
    }

    // The recipient read the messages of username (who then shows the read receipts)
    public static AuctionEvent read(Integer itemId, String senderUsername) {
        return new AuctionEvent("read", itemId, null, senderUsername);
    }

    // Live show video: peer has new signaling messages waiting (itemId = show id; no content, see LiveStreamService)
    // A viewer's peer id is the key to its inbox (and to sending in its name), so the public event carries only its
    // first 8 characters: enough for the viewer's browser to know the mail is its own, too little to rebuild the id.
    // The host's inbox is opened only by the organizer, so its name stays whole.
    public static AuctionEvent rtc(Integer showId, String peer) {
        return new AuctionEvent("rtc", showId, null, peerHint(peer));
    }

    public static String peerHint(String peer) {
        return peer == null || peer.startsWith("host-") || peer.length() <= 8 ? peer : peer.substring(0, 8);
    }

    // Live show video started (amount 1) or stopped (amount 0); itemId = show id
    public static AuctionEvent stream(Integer showId, boolean live) {
        return new AuctionEvent("stream", showId, live ? BigDecimal.ONE : BigDecimal.ZERO, null);
    }
}
