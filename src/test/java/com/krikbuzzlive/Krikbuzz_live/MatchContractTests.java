package com.krikbuzzlive.Krikbuzz_live;

import com.krikbuzzlive.Krikbuzz_live.service.Security;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.TestPropertySource;
import static org.junit.jupiter.api.Assertions.*;

@ActiveProfiles("match")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:matchtest;DB_CLOSE_DELAY=-1",
    "spring.datasource.driver-class-name=org.h2.Driver",
    "spring.datasource.username=sa",
    "spring.datasource.password=",
    "spring.jpa.hibernate.ddl-auto=create-drop",
    "app.jwt-secret=test-only-jwt-secret-with-32-characters-minimum",
    "app.redis-listener-enabled=false",
    "SIMULATOR_ENABLED=false"
})
class MatchContractTests {
    @LocalServerPort int port;
    @Autowired Security security;
    private final HttpClient http = HttpClient.newHttpClient();

    @Test void adminBallIsPersistedAndReplayable() throws Exception {
        assertEquals(200, request("GET", "/api/matches", null).statusCode());
        assertEquals(401, request("POST", "/api/matches/demo/simulate", null).statusCode());
        String token = security.token(1, "Admin", "admin");
        HttpResponse<String> created = request("POST", "/api/matches/demo/simulate", token);
        assertEquals(200, created.statusCode());
        assertTrue(created.body().contains("\"type\":\"ball\""));
        assertTrue(created.body().contains("\"seq\":1"));
        HttpResponse<String> replay = request("GET", "/api/matches/demo/balls?since=0", null);
        assertEquals(200, replay.statusCode());
        assertTrue(replay.body().contains("\"seq\":1"));
        assertTrue(request("GET", "/api/matches/demo/balls?since=1", null).body().contains("\"balls\":[]"));
    }

    private HttpResponse<String> request(String method, String path, String token) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://localhost:"+port+path));
        if (token != null) builder.header("Authorization", "Bearer " + token);
        builder.method(method, HttpRequest.BodyPublishers.noBody());
        return http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }
}
