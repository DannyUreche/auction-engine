package com.DannyU.auction_engine.dto;

import lombok.AllArgsConstructor;
import lombok.Data;

@Data
@AllArgsConstructor
public class AuthResponse {
    // Missing when a second step is needed
    private String token;
    // Two-factor login: the password was right, now send the code with this ticket to /api/auth/login/2fa
    private boolean twoFactorRequired;
    private String twoFactorTicket;
    // The password was right but the address is not confirmed yet: send the code from the email (to this address)
    // to /api/auth/verify-email/code
    private boolean emailVerificationRequired;
    private String email;

    public AuthResponse(String token) {
        this(token, false, null);
    }

    public AuthResponse(String token, boolean twoFactorRequired, String twoFactorTicket) {
        this(token, twoFactorRequired, twoFactorTicket, false, null);
    }

    public static AuthResponse confirmEmail(String email) {
        return new AuthResponse(null, false, null, true, email);
    }
}
