package com.DannyU.auction_engine.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

// Decide cine este administrator: username-urile din setarea app.admin-usernames
// (variabila de mediu ADMIN_USERNAMES pe server, ex: "danny,maria")
@Component
public class AdminAccess {

    private final Set<String> adminUsernames;

    public AdminAccess(@Value("${app.admin-usernames:}") String adminUsernames) {
        this.adminUsernames = Arrays.stream(adminUsernames.split(","))
                .map(String::trim)
                .filter(name -> !name.isEmpty())
                .collect(Collectors.toUnmodifiableSet());
    }

    public Set<String> usernames() {
        return adminUsernames;
    }

    public boolean isAdmin(String username) {
        return username != null && adminUsernames.contains(username);
    }

    // The role follows the name, so a listed name that has no account (never registered, or freed when its account
    // was deleted and renamed) must not be claimable by whoever registers it first. Letter case ignored, like usernames.
    public boolean isAdminName(String username) {
        return username != null && adminUsernames.stream().anyMatch(name -> name.equalsIgnoreCase(username.trim()));
    }
}
