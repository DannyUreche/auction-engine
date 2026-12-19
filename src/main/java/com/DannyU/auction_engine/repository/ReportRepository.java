package com.DannyU.auction_engine.repository;

import com.DannyU.auction_engine.entity.Report;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface ReportRepository extends JpaRepository<Report, Integer> {

    boolean existsByItemIdAndReporterUsername(Integer itemId, String username);

    List<Report> findByStatusOrderByCreatedAtAsc(Report.Status status);

    boolean existsByItemIdAndSourceAndStatus(Integer itemId, com.DannyU.auction_engine.entity.Report.Source source,
                                             com.DannyU.auction_engine.entity.Report.Status status);

    // What the public transparency report counts, without loading the reported listings
    interface Facts {
        Report.Reason getReason();

        Report.Source getSource();

        Report.Status getStatus();

        java.time.LocalDateTime getCreatedAt();

        java.time.LocalDateTime getResolvedAt();
    }

    List<Facts> findAllProjectedBy();
}
