package com.DannyU.auction_engine.repository;

import com.DannyU.auction_engine.entity.Passkey;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface PasskeyRepository extends JpaRepository<Passkey, Integer> {

    List<Passkey> findByUser_UsernameOrderByCreatedAtDesc(String username);

    Optional<Passkey> findByCredentialId(String credentialId);

    long countByUser_Id(Integer userId);
}
