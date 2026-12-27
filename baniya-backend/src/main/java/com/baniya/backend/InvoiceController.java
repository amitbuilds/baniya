package com.baniya.backend;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.util.List;

@RestController
@RequestMapping("/api/invoices")
@CrossOrigin(origins = {"http://localhost:5173", "https://baniya-kappa.vercel.app"})
public class InvoiceController {

    private final GeminiService geminiService;
    private final InvoiceRepository invoiceRepository;
    private final ProductRepository productRepository;
    private final GoogleAuthService googleAuthService;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public InvoiceController(
            GeminiService geminiService,
            InvoiceRepository invoiceRepository,
            ProductRepository productRepository,
            GoogleAuthService googleAuthService
    ) {
        this.geminiService = geminiService;
        this.invoiceRepository = invoiceRepository;
        this.productRepository = productRepository;
        this.googleAuthService = googleAuthService;
    }

    // Step 1 - Scan image with Gemini WITHOUT saving to DB yet
    @PostMapping("/scan")
    public ResponseEntity<?> scanInvoice(
            @RequestHeader("Authorization") String authHeader,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "invoiceType", defaultValue = "PURCHASE") String invoiceType
    ) {
        String userEmail;
        try {
            userEmail = googleAuthService.verifyAndGetEmail(authHeader);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Unauthorized: " + e.getMessage());
        }

        if (file.isEmpty()) {
            return ResponseEntity.badRequest().body("Please upload an invoice image.");
        }

        String mimeType = file.getContentType();
        if (mimeType == null || !mimeType.startsWith("image/")) {
            return ResponseEntity.badRequest().body("Only image files (JPG, PNG, etc.) are supported.");
        }

        try {
            Invoice preview = parseInvoiceFromImage(file, mimeType, invoiceType, userEmail);
            return ResponseEntity.ok(preview);
        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body("Failed to scan invoice: " + e.getMessage());
        }
    }

    // Step 2 - Save reviewed invoice & update live stock (scoped per user)
    @PostMapping("/confirm")
    @Transactional
    public ResponseEntity<?> confirmInvoice(
            @RequestHeader("Authorization") String authHeader,
            @RequestBody Invoice invoiceRequest
    ) {
        String userEmail;
        try {
            userEmail = googleAuthService.verifyAndGetEmail(authHeader);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Unauthorized: " + e.getMessage());
        }

        try {
            String invoiceType = invoiceRequest.getInvoiceType() != null
                    ? invoiceRequest.getInvoiceType().toUpperCase()
                    : "PURCHASE";

            // 1. DUPLICATE INVOICE CHECK (for THIS user only)
            String invNo = invoiceRequest.getInvoiceNumber();
            String supplier = invoiceRequest.getSupplierName();
            if (invNo != null && !invNo.isBlank() && supplier != null && !supplier.isBlank()) {
                boolean isDuplicate = invoiceRepository
                        .existsByUserEmailAndInvoiceNumberIgnoreCaseAndSupplierNameIgnoreCase(
                                userEmail,
                                invNo.trim(),
                                supplier.trim()
                        );
                if (isDuplicate) {
                    return ResponseEntity.status(409)
                            .body("Duplicate bill detected: Invoice #" + invNo.trim()
                                    + " from " + supplier.trim() + " already exists.");
                }
            }

            // 2. NEGATIVE STOCK GUARD (Only for SALE invoices, for THIS user)
            if ("SALE".equalsIgnoreCase(invoiceType) && invoiceRequest.getItems() != null) {
                for (InvoiceItem reqItem : invoiceRequest.getItems()) {
                    if (reqItem.getProductName() == null || reqItem.getQuantity() == null) {
                        continue;
                    }

                    String cleanName = reqItem.getProductName().trim();
                    Product product = productRepository
                            .findByUserEmailAndProductNameIgnoreCase(userEmail, cleanName)
                            .orElse(null);

                    double available = (product != null && product.getStockQuantity() != null)
                            ? product.getStockQuantity()
                            : 0.0;

                    if (available < reqItem.getQuantity()) {
                        return ResponseEntity.badRequest().body(
                                "Not enough stock for '" + cleanName
                                        + "'. Available: " + available
                                        + ", Requested: " + reqItem.getQuantity()
                        );
                    }
                }
            }

            // 3. SAVE INVOICE & UPDATE STOCK
            Invoice invoice = new Invoice();
            invoice.setUserEmail(userEmail);
            invoice.setInvoiceType(invoiceType);
            invoice.setFileName(invoiceRequest.getFileName());
            invoice.setFileType(invoiceRequest.getFileType());
            invoice.setFileSize(invoiceRequest.getFileSize());
            invoice.setSupplierName(supplier);
            invoice.setSupplierGstin(invoiceRequest.getSupplierGstin());
            invoice.setInvoiceNumber(invNo);
            invoice.setInvoiceDate(invoiceRequest.getInvoiceDate());
            invoice.setGstRate(invoiceRequest.getGstRate());
            invoice.setGrandTotal(invoiceRequest.getGrandTotal());

            if (invoiceRequest.getItems() != null) {
                for (InvoiceItem reqItem : invoiceRequest.getItems()) {
                    InvoiceItem item = new InvoiceItem();
                    item.setProductName(reqItem.getProductName());
                    item.setQuantity(reqItem.getQuantity());
                    item.setUnit(reqItem.getUnit());
                    item.setUnitPrice(reqItem.getUnitPrice());
                    item.setTotal(reqItem.getTotal());
                    invoice.addItem(item);
                }
            }

            Invoice saved = invoiceRepository.save(invoice);
            updateProductStock(saved, userEmail);

            return ResponseEntity.ok(saved);
        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body("Failed to save invoice: " + e.getMessage());
        }
    }

    @PostMapping("/upload")
    public ResponseEntity<?> uploadInvoice(
            @RequestHeader("Authorization") String authHeader,
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "invoiceType", defaultValue = "PURCHASE") String invoiceType
    ) {
        String userEmail;
        try {
            userEmail = googleAuthService.verifyAndGetEmail(authHeader);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Unauthorized: " + e.getMessage());
        }

        if (file.isEmpty()) {
            return ResponseEntity.badRequest().body("Please upload an invoice image.");
        }

        String mimeType = file.getContentType();
        if (mimeType == null || !mimeType.startsWith("image/")) {
            return ResponseEntity.badRequest().body("Only image files (JPG, PNG, etc.) are supported.");
        }

        try {
            Invoice invoice = parseInvoiceFromImage(file, mimeType, invoiceType, userEmail);
            Invoice saved = invoiceRepository.save(invoice);
            updateProductStock(saved, userEmail);

            return ResponseEntity.ok(saved);
        } catch (Exception e) {
            return ResponseEntity.internalServerError()
                    .body("Failed to process invoice: " + e.getMessage());
        }
    }

    @GetMapping
    public ResponseEntity<?> getAllInvoices(@RequestHeader("Authorization") String authHeader) {
        try {
            String userEmail = googleAuthService.verifyAndGetEmail(authHeader);
            return ResponseEntity.ok(invoiceRepository.findAllByUserEmailOrderByUploadedAtDesc(userEmail));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Unauthorized: " + e.getMessage());
        }
    }

    @GetMapping("/products")
    public ResponseEntity<?> getAllProducts(@RequestHeader("Authorization") String authHeader) {
        try {
            String userEmail = googleAuthService.verifyAndGetEmail(authHeader);
            return ResponseEntity.ok(productRepository.findAllByUserEmail(userEmail));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).body("Unauthorized: " + e.getMessage());
        }
    }

    // Shared helper to call Gemini and build an Invoice object
    private Invoice parseInvoiceFromImage(MultipartFile file, String mimeType, String invoiceType, String userEmail) throws Exception {
        String extractedJson = geminiService.extractInvoiceFromImage(file.getBytes(), mimeType);
        JsonNode root = objectMapper.readTree(extractedJson);

        Invoice invoice = new Invoice();
        invoice.setUserEmail(userEmail);
        invoice.setInvoiceType(invoiceType.toUpperCase());
        invoice.setFileName(file.getOriginalFilename());
        invoice.setFileType(mimeType);
        invoice.setFileSize(file.getSize());

        invoice.setSupplierName(getTextOrNull(root, "supplierName"));
        invoice.setSupplierGstin(getTextOrNull(root, "supplierGstin"));
        invoice.setInvoiceNumber(getTextOrNull(root, "invoiceNumber"));
        invoice.setInvoiceDate(getTextOrNull(root, "invoiceDate"));
        invoice.setGstRate(getDoubleOrNull(root, "gstRate"));
        invoice.setGrandTotal(getDoubleOrNull(root, "grandTotal"));

        JsonNode itemsNode = root.get("items");
        if (itemsNode != null && itemsNode.isArray()) {
            for (JsonNode itemNode : itemsNode) {
                InvoiceItem item = new InvoiceItem();
                item.setProductName(getTextOrNull(itemNode, "productName"));
                item.setQuantity(getDoubleOrNull(itemNode, "quantity"));
                item.setUnit(getTextOrNull(itemNode, "unit"));
                item.setUnitPrice(getDoubleOrNull(itemNode, "unitPrice"));
                item.setTotal(getDoubleOrNull(itemNode, "total"));
                invoice.addItem(item);
            }
        }

        return invoice;
    }

    // Shared helper to update live stock in 'products' table (scoped per user)
    private void updateProductStock(Invoice saved, String userEmail) {
        boolean isSale = "SALE".equalsIgnoreCase(saved.getInvoiceType());

        for (InvoiceItem item : saved.getItems()) {
            if (item.getProductName() == null || item.getQuantity() == null) {
                continue;
            }

            String cleanName = item.getProductName().trim();
            Product product = productRepository
                    .findByUserEmailAndProductNameIgnoreCase(userEmail, cleanName)
                    .orElseGet(() -> {
                        Product newProduct = new Product();
                        newProduct.setUserEmail(userEmail);
                        newProduct.setProductName(cleanName);
                        newProduct.setStockQuantity(0.0);
                        return newProduct;
                    });

            double qtyChange = isSale ? -item.getQuantity() : item.getQuantity();
            product.setStockQuantity(product.getStockQuantity() + qtyChange);
            product.setUnit(item.getUnit());
            product.setLastUnitPrice(item.getUnitPrice());

            productRepository.save(product);
        }
    }

    private String getTextOrNull(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return (value == null || value.isNull()) ? null : value.asText();
    }

    private Double getDoubleOrNull(JsonNode node, String field) {
        JsonNode value = node.get(field);
        return (value == null || value.isNull() || !value.isNumber()) ? null : value.asDouble();
    }
}