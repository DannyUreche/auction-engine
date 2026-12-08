package com.DannyU.auction_engine.entity;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.persistence.*;
import lombok.Data;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

import java.time.LocalDateTime;
import java.util.Map;
import java.util.TreeMap;

// A saved search: the URL parameters of the search page (q, cat, sub, a.<key>, type, county, min, max, cur, sort),
// a name, and whether a new matching auction sends a notification (AlertService)
@Data
@Entity
@Table(name = "saved_alerts")
public class SavedAlert {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @JsonIgnore
    @ManyToOne
    @JoinColumn(name = "user_id", nullable = false)
    private User user;

    @Column(nullable = false, length = 80)
    private String name;

    // JSON object, keys sorted (two equal searches give the same text)
    @JsonIgnore
    @Column(name = "filters", nullable = false)
    private String filtersJson;

    // a new matching auction sends a notification
    @Column(name = "notify", nullable = false)
    private boolean notifications = true;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt = LocalDateTime.now();

    @JsonProperty("filters")
    public Map<String, String> getFilters() {
        return JSON.readValue(filtersJson, new TypeReference<TreeMap<String, String>>() { });
    }

    public void setFilters(Map<String, String> filters) {
        filtersJson = JSON.writeValueAsString(new TreeMap<>(filters));
    }
}
