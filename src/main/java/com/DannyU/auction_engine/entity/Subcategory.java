package com.DannyU.auction_engine.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Data;

// A group (level 2) or a subcategory (level 3) under one of the main categories (level 1 = Category). Seeded by V53.
@Data
@Entity
@Table(name = "subcategories")
public class Subcategory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Integer id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private Category category;

    @Column(name = "parent_id")
    private Integer parentId;

    @Column(nullable = false, unique = true, length = 120)
    private String slug;

    @Column(nullable = false, length = 100)
    private String name;

    @Column(nullable = false)
    private short level;

    @Column(name = "sort_order", nullable = false)
    private int sortOrder;

    // Regular expression on the lowercase item name that places older listings here (TaxonomyService.guess)
    private String keywords;

    @Column(nullable = false)
    private boolean active = true;
}
