package com.krikbuzzlive.Krikbuzz_live.service;

import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.ObjectMapper;
import static org.junit.jupiter.api.Assertions.*;

class AiClientTests {
    @Test void geminiUsesNativeRequestAndParsesDecisions() throws Exception {
        AtomicReference<String> body = new AtomicReference<>();
        AtomicReference<String> key = new AtomicReference<>();
        HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1beta/models/gemini-3.5-flash-lite:generateContent", exchange -> {
            key.set(exchange.getRequestHeaders().getFirst("x-goog-api-key"));
            body.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            String answer = body.get().contains("Moderate cricket fan chat") ? "BLOCK" : "TOP_SCORER";
            byte[] response = ("{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"" + answer + "\"}]}}]}")
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            try (var output = exchange.getResponseBody()) { output.write(response); }
        });
        server.start();
        try {
            AiClient ai = new AiClient("", "", "", "test-key",
                    "http://127.0.0.1:" + server.getAddress().getPort() + "/v1beta/models",
                    "gemini-3.5-flash-lite", new ObjectMapper());
            assertTrue(ai.configured());
            assertEquals("TOP_SCORER", ai.classifyQuestion("Who made the most runs?"));
            assertEquals("test-key", key.get());
            assertTrue(body.get().contains("systemInstruction"));
            assertTrue(body.get().contains("contents"));
            assertTrue(ai.abusive("Targeted abusive message"));
        } finally { server.stop(0); }
    }
}
