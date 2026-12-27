package com.baniya.backend;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface InvoiceRepository extends JpaRepository<Invoice, Long> {
    List<Invoice> findAllByUserEmailOrderByUploadedAtDesc(String userEmail);

    boolean existsByUserEmailAndInvoiceNumberIgnoreCaseAndSupplierNameIgnoreCase(
            String userEmail,
            String invoiceNumber,
            String supplierName
    );
}