package com.krikbuzzlive.Krikbuzz_live.controller;

import com.krikbuzzlive.Krikbuzz_live.service.AuthService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("auth")
@RequestMapping("/api/auth")
public class AuthController {
    private final AuthService auth;
    public AuthController(AuthService auth) { this.auth = auth; }

    record Signup(@NotBlank @Email String email, @NotBlank @Size(min=6) String password,
                  @NotBlank @Size(max=80) String name) {}
    record Login(@NotBlank String email, @NotBlank String password) {}

    @PostMapping("/signup") Map<String, Object> signup(@Valid @RequestBody Signup input) {
        return auth.signup(input.email(), input.password(), input.name());
    }
    @PostMapping("/login") Map<String, Object> login(@Valid @RequestBody Login input) {
        return auth.login(input.email(), input.password());
    }
}
