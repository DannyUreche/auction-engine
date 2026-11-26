package com.DannyU.auction_engine.repository;

import com.DannyU.auction_engine.entity.ModerationDecision;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface ModerationDecisionRepository extends JpaRepository<ModerationDecision, Integer> {

    List<ModerationDecision> findByUser_UsernameOrderByCreatedAtDesc(String username);

    List<ModerationDecision> findByAppealStatusOrderByAppealAtAsc(ModerationDecision.AppealStatus status);

    Optional<ModerationDecision> findFirstByUser_IdAndActionOrderByCreatedAtDesc(Integer userId, ModerationDecision.Action action);

    List<ModerationDecision> findAllByOrderByCreatedAtDesc();
}
