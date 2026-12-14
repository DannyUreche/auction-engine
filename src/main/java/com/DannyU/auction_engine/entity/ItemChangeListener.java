package com.DannyU.auction_engine.entity;

import com.DannyU.auction_engine.service.SearchCache;
import jakarta.persistence.PostPersist;
import jakarta.persistence.PostRemove;
import jakarta.persistence.PostUpdate;

// Every insert, update or delete of an item row through Hibernate empties the cached search answers (SearchCache).
// Native UPDATEs (the Dutch price drops, view counts, backfills) don't come through here.
public class ItemChangeListener {

    @PostPersist
    @PostUpdate
    @PostRemove
    void changed(Item item) {
        SearchCache.listingsChanged();
    }
}
