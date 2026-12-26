package com.krikbuzzlive.Krikbuzz_live.service;

import com.krikbuzzlive.Krikbuzz_live.repository.UserAccount;
import com.krikbuzzlive.Krikbuzz_live.repository.UserRepository;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
@Profile("auth")
public class AuthService {
    private final UserRepository users;
    private final Security security;
    public AuthService(UserRepository users, Security security) { this.users = users; this.security = security; }

    public Map<String, Object> signup(String rawEmail, String password, String rawName) {
        String email = rawEmail.trim().toLowerCase();
        if (users.findByEmail(email).isPresent()) throw new ResponseStatusException(HttpStatus.CONFLICT, "Email already registered");
        UserAccount user = new UserAccount();
        user.email = email;
        user.name = rawName.trim();
        user.passwordHash = security.hash(password);
        try { user = users.saveAndFlush(user); }
        catch (DataIntegrityViolationException e) { throw new ResponseStatusException(HttpStatus.CONFLICT, "Email already registered"); }
        return response(user);
    }

    public Map<String, Object> login(String rawEmail, String password) {
        UserAccount user = users.findByEmail(rawEmail.trim().toLowerCase())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials"));
        if (!security.matches(password, user.passwordHash))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid credentials");
        return response(user);
    }

    private Map<String, Object> response(UserAccount user) {
        return Map.of("token", security.token(user.id, user.name, user.role),
                "user", Map.of("id", user.id, "email", user.email, "name", user.name, "role", user.role));
    }
}

@org.springframework.context.annotation.Configuration
@Profile("auth")
class AdminSeed {
    @Bean CommandLineRunner seedAdmin(UserRepository users, Security security,
            @Value("${app.admin-email}") String email, @Value("${app.admin-password}") String password) {
        return args -> {
            if (password.isBlank()) return;
            var existing = users.findByEmail(email.toLowerCase());
            if (existing.isPresent()) {
                UserAccount admin = existing.get();
                if ("admin".equals(admin.role) && !security.matches(password, admin.passwordHash)) {
                    admin.passwordHash = security.hash(password);
                    users.save(admin);
                }
                return;
            }
            UserAccount user = new UserAccount();
            user.email = email.toLowerCase(); user.name = "Match Admin";
            user.role = "admin"; user.passwordHash = security.hash(password);
            users.save(user);
        };
    }
}
