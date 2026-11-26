package com.DannyU.auction_engine.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import lombok.Data;

import java.time.LocalDateTime;

// A moderation decision with its statement of reasons (DSA art. 17) and the appeal against it (art. 20)
@Data
@Entity
@Table(name = "moderation_decisions")
public class ModerationDecision {

    public enum Action { ITEM_REMOVED, ACCOUNT_BLOCKED }

    public enum AppealStatus { PENDING, UPHELD, REVERSED }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @JsonIgnore
    @ManyToOne
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(name = "item_id")
    private Integer itemId;

    @Column(name = "item_name", length = 100)
    private String itemName;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private Action action;

    // One of Report.Reason (FRAUD, PROHIBITED, WRONG_CATEGORY, OFFENSIVE, OTHER)
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private Report.Reason ground;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String explanation;

    @Column(name = "detected_by_ai", nullable = false)
    private boolean detectedByAi;

    @Column(name = "reports_handled", nullable = false)
    private int reportsHandled;

    @Column(name = "first_report_at")
    private LocalDateTime firstReportAt;

    @JsonIgnore
    @Column(nullable = false, length = 50)
    private String admin;

    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    @Column(name = "appeal_text", columnDefinition = "TEXT")
    private String appealText;

    @Column(name = "appeal_at")
    private LocalDateTime appealAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "appeal_status", length = 12)
    private AppealStatus appealStatus;

    @Column(name = "appeal_reply", columnDefinition = "TEXT")
    private String appealReply;

    @Column(name = "appeal_resolved_at")
    private LocalDateTime appealResolvedAt;

    public String getUsername() {
        return user == null ? null : user.getUsername();
    }
}
