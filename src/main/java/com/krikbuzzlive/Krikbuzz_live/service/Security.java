package com.krikbuzzlive.Krikbuzz_live.service;

import tools.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.Map;
import java.security.SecureRandom;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

@Component
public class Security {
    private final byte[] secret;
    private final ObjectMapper json;
    private final BCryptPasswordEncoder passwords = new BCryptPasswordEncoder();

    public Security(@Value("${app.jwt-secret}") String secret, ObjectMapper json, Environment environment) {
        String effectiveSecret = secret;
        if (effectiveSecret.isBlank() && environment.acceptsProfiles(Profiles.of("hackathon"))) {
            byte[] generated = new byte[32];
            new SecureRandom().nextBytes(generated);
            effectiveSecret = Base64.getEncoder().encodeToString(generated);
        }
        if (effectiveSecret.length() < 32) throw new IllegalArgumentException("JWT_SECRET must be at least 32 characters");
        this.secret = effectiveSecret.getBytes(StandardCharsets.UTF_8);
        this.json = json;
    }

    public String hash(String password) { return passwords.encode(password); }
    public boolean matches(String password, String hash) { return passwords.matches(password, hash); }

    public String token(long userId, String name, String role) {
        try {
            String header = encode(json.writeValueAsBytes(Map.of("alg", "HS256", "typ", "JWT")));
            String payload = encode(json.writeValueAsBytes(Map.of("sub", String.valueOf(userId), "name", name,
                    "role", role, "exp", Instant.now().plusSeconds(86400).getEpochSecond())));
            String body = header + "." + payload;
            return body + "." + encode(sign(body));
        } catch (Exception e) { throw new IllegalStateException(e); }
    }

    public Identity require(HttpServletRequest request) {
        String header = request.getHeader("Authorization");
        if (header == null || !header.startsWith("Bearer "))
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Bearer token required");
        return verify(header.substring(7));
    }

    public Identity verify(String token) {
        try {
            String[] parts = token.split("\\.");
            if (parts.length != 3) throw new IllegalArgumentException();
            byte[] expected = sign(parts[0] + "." + parts[1]);
            if (!java.security.MessageDigest.isEqual(expected, Base64.getUrlDecoder().decode(parts[2])))
                throw new IllegalArgumentException();
            @SuppressWarnings("unchecked") Map<String, Object> claims = json.readValue(Base64.getUrlDecoder().decode(parts[1]), Map.class);
            if (((Number) claims.get("exp")).longValue() <= Instant.now().getEpochSecond()) throw new IllegalArgumentException();
            return new Identity(Long.parseLong((String) claims.get("sub")), (String) claims.get("name"), (String) claims.get("role"));
        } catch (Exception e) { throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Invalid or expired token"); }
    }

    public Identity admin(HttpServletRequest request) {
        Identity identity = require(request);
        if (!"admin".equals(identity.role())) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Admin only");
        return identity;
    }

    private byte[] sign(String body) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret, "HmacSHA256"));
        return mac.doFinal(body.getBytes(StandardCharsets.UTF_8));
    }
    private String encode(byte[] data) { return Base64.getUrlEncoder().withoutPadding().encodeToString(data); }
    public record Identity(long id, String name, String role) {}
}
