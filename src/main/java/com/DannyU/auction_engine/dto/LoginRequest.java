package com.DannyU.auction_engine.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class LoginRequest {

    @NotBlank(message = "Scrie username-ul sau emailul!")
    // no username (50) or email address (254) is longer
    @Size(max = 254, message = "Username, email sau parola incorecta!")
    @io.swagger.v3.oas.annotations.media.Schema(example = "ana_pop", description = "Username-ul sau adresa de email a contului")
    private String username;

    @NotBlank(message = "Parola este obligatorie!")
    @io.swagger.v3.oas.annotations.media.Schema(example = "parola123")
    private String password;
}
