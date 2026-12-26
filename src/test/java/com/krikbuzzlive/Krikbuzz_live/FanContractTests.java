package com.krikbuzzlive.Krikbuzz_live;

import com.krikbuzzlive.Krikbuzz_live.service.Security;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.TestPropertySource;
import static org.junit.jupiter.api.Assertions.*;

@ActiveProfiles("fan")
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@TestPropertySource(properties = {
    "spring.datasource.url=jdbc:h2:mem:fantest;DB_CLOSE_DELAY=-1",
    "spring.datasource.driver-class-name=org.h2.Driver",
    "spring.datasource.username=sa",
    "spring.datasource.password=",
    "spring.jpa.hibernate.ddl-auto=create-drop",
    "app.jwt-secret=test-only-jwt-secret-with-32-characters-minimum"
})
class FanContractTests {
    private static final AtomicBoolean completed = new AtomicBoolean(false);
    private static HttpServer stub;
    @LocalServerPort int port;
    @Autowired Security security;
    private final HttpClient http = HttpClient.newHttpClient();

    @DynamicPropertySource static void matchUrl(DynamicPropertyRegistry registry) throws Exception {
        stub = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        stub.createContext("/api/matches/demo/score", exchange -> {
            String body = completed.get() ? "{\"innings\":1,\"over\":1,\"ball\":0,\"runs\":7,\"wickets\":0,\"overs\":\"1.0\",\"runRate\":7.0}"
                    : "{\"innings\":1,\"over\":0,\"ball\":0,\"runs\":0,\"wickets\":0,\"overs\":\"0.0\",\"runRate\":0.0}";
            respond(exchange, body);
        });
        stub.createContext("/api/matches/demo/balls", exchange -> {
            StringBuilder body = new StringBuilder("{\"balls\":[");
            if (completed.get()) for (int i=1; i<=6; i++) {
                if (i>1) body.append(',');
                body.append("{\"innings\":1,\"over\":0,\"ball\":").append(i)
                    .append(",\"runs\":").append(i==1 ? 2 : 1)
                    .append(",\"extras\":0,\"legal\":true,\"batter\":\"Rohit Sharma\",\"commentary\":\"Run scored\"}");
            }
            respond(exchange, body.append("]}").toString());
        });
        stub.start();
        registry.add("app.match-url", () -> "http://127.0.0.1:" + stub.getAddress().getPort());
    }
    private static void respond(com.sun.net.httpserver.HttpExchange exchange, String body) throws java.io.IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(200, bytes.length);
        try (var out = exchange.getResponseBody()) { out.write(bytes); }
    }
    @AfterAll static void stop() { if (stub != null) stub.stop(0); }

    @Test void predictionScoringChatAndGroundedAnswers() throws Exception {
        String token = security.token(77, "Test Fan", "fan");
        String prediction = "{\"innings\":1,\"over\":0,\"bucket\":\"6-10\"}";
        assertEquals(200, post("/api/matches/demo/predictions", prediction, token).statusCode());
        assertEquals(409, post("/api/matches/demo/predictions", prediction, token).statusCode());
        completed.set(true);
        assertTrue(get("/api/matches/demo/leaderboard").body().contains("\"points\":10"));
        assertEquals(422, post("/api/matches/demo/chat", "{\"text\":\"You idiot\"}", token).statusCode());
        for (int i=0; i<5; i++) assertEquals(200, post("/api/matches/demo/chat", "{\"text\":\"Great shot " + i + "\"}", token).statusCode());
        assertEquals(429, post("/api/matches/demo/chat", "{\"text\":\"Another message\"}", token).statusCode());
        assertTrue(post("/api/matches/demo/ask", "{\"question\":\"Who is the top scorer?\"}", null).body().contains("Rohit Sharma"));
    }

    private HttpResponse<String> get(String path) throws Exception { return send("GET", path, null, null); }
    private HttpResponse<String> post(String path, String body, String token) throws Exception { return send("POST", path, body, token); }
    private HttpResponse<String> send(String method, String path, String body, String token) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://localhost:"+port+path));
        if (body != null) builder.header("Content-Type", "application/json");
        if (token != null) builder.header("Authorization", "Bearer "+token);
        builder.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        return http.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }
}
