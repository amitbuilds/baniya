
package com.baniya.backend;

import org.springframework.web.bind.annotation.*;

@RestController
@CrossOrigin(origins = "http://localhost:5173")
public class HelloController {

    @GetMapping("/")
    public String home() {
        return "Welcome to Baniya Backend! Server is running.";
    }

    @GetMapping("/api/hello")
    public String hello() {
        return "Hello! SmartShop Backend is working!";
    }
}
