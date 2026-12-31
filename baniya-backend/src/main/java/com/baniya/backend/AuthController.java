package com.baniya.backend;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/auth")
@CrossOrigin(origins = {"http://localhost:5173", "https://baniya-kappa.vercel.app"})
public class AuthController {

    private final GoogleAuthService googleAuthService;
    private final JwtService jwtService;

    public AuthController(GoogleAuthService googleAuthService, JwtService jwtService) {
        this.googleAuthService = googleAuthService;
        this.jwtService = jwtService;
    }

    @PostMapping("/google")
    public ResponseEntity<?> exchangeGoogleToken(@RequestBody Map<String, String> body) {
        String googleToken = body.get("token");
        if (googleToken == null || googleToken.isBlank()) {
            return ResponseEntity.badRequest().body("Missing Google token");
        }

        try {
            String email = googleAuthService.verifyAndGetEmail("Bearer " + googleToken);
            String appJwt = jwtService.generateToken(email);
            return ResponseEntity.ok(Map.of(
                    "token", appJwt,
                    "email", email
            ));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                    .body("Invalid Google token: " + e.getMessage());
        }
    }
}