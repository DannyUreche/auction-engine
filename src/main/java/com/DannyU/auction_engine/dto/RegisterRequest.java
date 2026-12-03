package com.DannyU.auction_engine.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class RegisterRequest {

    @NotBlank(message = "Username-ul este obligatoriu!")
    @Size(min = 3, max = 50, message = "Username-ul trebuie sa aiba intre 3 si 50 de caractere!")
    // Letters, digits, dot, dash and underscore: it appears in links (/users/<name>), mentions and notifications
    @jakarta.validation.constraints.Pattern(regexp = "^[A-Za-z0-9._-]*$", message = "Username-ul poate contine doar litere, cifre, punct, minus si underscore!")
    @io.swagger.v3.oas.annotations.media.Schema(example = "ana_pop")
    private String username;

    @NotBlank(message = "Email-ul este obligatoriu!")
    @Email(message = "Email-ul nu este valid!")
    @Size(max = 100, message = "Email-ul poate avea maxim 100 de caractere!")
    @io.swagger.v3.oas.annotations.media.Schema(example = "ana@example.com")
    private String email;

    @NotBlank(message = "Parola este obligatorie!")
    // BCrypt only uses the first 72 bytes (and Spring refuses longer passwords)
    @Size(min = 6, message = "Parola trebuie sa aiba minim 6 caractere!")
    @Size(max = 72, message = "Parola poate avea maxim 72 de caractere!")
    @io.swagger.v3.oas.annotations.media.Schema(example = "parola123", description = "minim 6 caractere")
    private String password;

    // Optional: the country (Markets.ALL) and the interface language; Romania / Romanian when missing
    @io.swagger.v3.oas.annotations.media.Schema(example = "RO", description = "Codul tarii (RO, MD, PL, ...)")
    private String country;

    @io.swagger.v3.oas.annotations.media.Schema(example = "ro", description = "Limba interfetei: ro sau en")
    private String language;
}
