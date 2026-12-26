package com.baniya.backend;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface InvoiceRepository extends JpaRepository<Invoice, Long> {
    List<Invoice> findAllByOrderByUploadedAtDesc();

    // <-- ADDED: Check for duplicate bill by invoice number + supplier name
    boolean existsByInvoiceNumberIgnoreCaseAndSupplierNameIgnoreCase(
            String invoiceNumber,
            String supplierName
    );
}