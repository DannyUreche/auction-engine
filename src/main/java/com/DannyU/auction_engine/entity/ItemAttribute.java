package com.DannyU.auction_engine.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;

// One characteristic of a listing (table item_attributes, V54): e.g. memorie = "128 GB" or an = "2018" (num 2018).
// The allowed keys and values come from attribute_definitions of the listing's subcategory (AttributeService).
@Data
@Embeddable
@NoArgsConstructor
@AllArgsConstructor
public class ItemAttribute {

    @Column(name = "attr_key", nullable = false, length = 40)
    private String attrKey;

    @Column(nullable = false, length = 80)
    private String value;

    // the number of a NUMBER characteristic (range filters); null for the others
    @Column(precision = 14, scale = 2)
    private BigDecimal num;
}
