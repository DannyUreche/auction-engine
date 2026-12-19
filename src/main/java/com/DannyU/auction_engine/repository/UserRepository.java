package com.DannyU.auction_engine.repository;

import com.DannyU.auction_engine.entity.User;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface UserRepository extends JpaRepository<User, Integer> {

    boolean existsByEmailEndingWith(String suffix);

    boolean existsByUsernameIgnoreCase(String username);


    // Spring Data JPA va genera automat codul SQL pentru metodele astea doar pe baza numelui lor!
    Optional<User> findByUsername(String username);

    Optional<User> findByEmail(String email);

    // Login by email: addresses may differ only in letter case, so take the oldest account
    Optional<User> findFirstByEmailIgnoreCaseOrderByIdAsc(String email);

    default Optional<User> findByEmailIgnoreCase(String email) {
        return findFirstByEmailIgnoreCaseOrderByIdAsc(email);
    }

    boolean existsByUsername(String username);

    boolean existsByEmail(String email);

    // Mail providers ignore letter case, so "Ana@x.ro" and "ana@x.ro" are the same inbox
    boolean existsByEmailIgnoreCase(String email);

    // New accounts in a time window (site-wide registration ceiling in AuthService)
    long countByCreatedAtAfterAndEmailNotLike(java.time.LocalDateTime since, String emailPattern);
}
