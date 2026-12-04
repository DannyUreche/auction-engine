package com.DannyU.auction_engine.repository;

import com.DannyU.auction_engine.entity.Subcategory;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;

public interface SubcategoryRepository extends JpaRepository<Subcategory, Integer> {

    List<Subcategory> findByActiveTrueOrderByLevelAscSortOrderAsc();
}
