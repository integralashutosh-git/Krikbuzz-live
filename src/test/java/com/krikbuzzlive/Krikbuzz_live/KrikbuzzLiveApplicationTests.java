package com.krikbuzzlive.Krikbuzz_live;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import static org.junit.jupiter.api.Assertions.*;

@ActiveProfiles("auth")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:krikbuzztest;DB_CLOSE_DELAY=-1",
    "spring.datasource.driver-class-name=org.h2.Driver",
    "spring.datasource.username=sa",
    "spring.datasource.password=",
    "spring.jpa.hibernate.ddl-auto=create-drop",
    "app.jwt-secret=test-only-jwt-secret-with-32-characters-minimum",
    "app.admin-password="
})
class KrikbuzzLiveApplicationTests {
    @LocalServerPort int port;
    private final HttpClient http = HttpClient.newHttpClient();

    @Test void requiredAuthContract() throws Exception {
        assertEquals(200, request("GET", "/api/health", null).statusCode());
        String email = "fan-" + System.nanoTime() + "@example.com";
        String signup = "{\"email\":\"" + email + "\",\"name\":\"Test Fan\",\"password\":\"strongpass123\"}";
        HttpResponse<String> created = request("POST", "/api/auth/signup", signup);
        assertEquals(200, created.statusCode());
        assertTrue(created.body().contains("\"token\""));
        assertTrue(created.body().contains("\"role\":\"fan\""));
        assertEquals(409, request("POST", "/api/auth/signup", signup).statusCode());
        assertEquals(401, request("POST", "/api/auth/login", "{\"email\":\""+email+"\",\"password\":\"wrongpass\"}").statusCode());
        assertEquals(200, request("POST", "/api/auth/login", "{\"email\":\""+email+"\",\"password\":\"strongpass123\"}").statusCode());
    }

    private HttpResponse<String> request(String method, String path, String body) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://localhost:"+port+path));
        if (body != null) builder.header("Content-Type", "application/json");
        builder.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        return http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }
}
