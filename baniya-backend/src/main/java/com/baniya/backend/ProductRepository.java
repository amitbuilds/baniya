package com.baniya.backend;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;

public interface ProductRepository extends JpaRepository<Product, Long> {
    List<Product> findAllByUserEmail(String userEmail);

    Optional<Product> findByUserEmailAndProductNameIgnoreCase(String userEmail, String productName);
}