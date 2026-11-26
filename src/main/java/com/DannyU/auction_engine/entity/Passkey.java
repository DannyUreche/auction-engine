package com.DannyU.auction_engine.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.Data;

import java.time.LocalDateTime;

// A passkey (WebAuthn credential) of a user: its id (base64url) and public key; the private key stays on the device
@Data
@Entity
@Table(name = "passkeys")
public class Passkey {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @JsonIgnore
    @ManyToOne
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @JsonIgnore
    @Column(name = "credential_id", nullable = false, unique = true, length = 1400)
    private String credentialId;

    @JsonIgnore
    @Column(name = "public_key", nullable = false)
    private byte[] publicKey;

    @JsonIgnore
    @Column(nullable = false)
    private int algorithm;

    @JsonIgnore
    @Column(name = "sign_count", nullable = false)
    private long signCount;

    @Column(nullable = false, length = 60)
    private String name;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "last_used_at")
    private LocalDateTime lastUsedAt;
}
