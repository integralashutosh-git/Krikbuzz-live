package com.krikbuzzlive.Krikbuzz_live.service;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.util.UriComponentsBuilder;

/** Reads current match score snapshots from CricketData without exposing its API key to the browser. */
@Service
public class CricketDataService {
    private final ObjectMapper json;
    private final RestClient client;
    private final String apiKey;
    private final Duration cacheTtl;
    private volatile Snapshot cached;

    CricketDataService(ObjectMapper json,
            @Value("${app.cricketdata-api-key:}") String apiKey,
            @Value("${app.cricketdata-cache-ms:900000}") long cacheMillis) {
        this.json = json;
        this.client = RestClient.builder().baseUrl("https://api.cricapi.com/v1").build();
        this.apiKey = apiKey == null ? "" : apiKey.trim();
        this.cacheTtl = Duration.ofMillis(Math.max(60_000, cacheMillis));
    }

    public Map<String, Object> currentMatches() {
        if (apiKey.isBlank()) return Map.of("configured", false, "matches", List.of(),
                "message", "Add CRICKETDATA_API_KEY to enable CricketData live scores.");
        Snapshot snapshot = cached;
        if (snapshot != null && Instant.now().isBefore(snapshot.fetchedAt().plus(cacheTtl))) return response(snapshot, false);
        synchronized (this) {
            snapshot = cached;
            if (snapshot != null && Instant.now().isBefore(snapshot.fetchedAt().plus(cacheTtl))) return response(snapshot, false);
            try {
                String uri = UriComponentsBuilder.fromPath("/currentMatches")
                        .queryParam("apikey", apiKey).queryParam("offset", 0).build().encode().toUriString();
                String body = client.get().uri(uri).retrieve().body(String.class);
                JsonNode root = json.readTree(body == null ? "{}" : body);
                if (!"success".equalsIgnoreCase(root.path("status").asText())) {
                    throw new IllegalStateException("CricketData returned an unsuccessful response.");
                }
                List<Map<String, Object>> matches = new ArrayList<>();
                JsonNode rows = root.path("data");
                if (rows.isArray()) for (JsonNode row : rows) matches.add(normalize(row));
                snapshot = new Snapshot(List.copyOf(matches), Instant.now());
                cached = snapshot;
                return response(snapshot, false);
            } catch (Exception e) {
                if (snapshot != null) return response(snapshot, true);
                throw new IllegalStateException("CricketData is unavailable. Check the API key, quota, and provider status.", e);
            }
        }
    }

    private Map<String, Object> normalize(JsonNode row) {
        Map<String, Object> match = new LinkedHashMap<>();
        match.put("id", text(row, "id"));
        match.put("name", text(row, "name"));
        match.put("matchType", text(row, "matchType"));
        match.put("status", text(row, "status"));
        match.put("venue", text(row, "venue"));
        match.put("date", text(row, "date"));
        match.put("teams", strings(row.path("teams")));
        List<Map<String, Object>> scores = new ArrayList<>();
        JsonNode scoreRows = row.path("score");
        if (scoreRows.isArray()) for (JsonNode score : scoreRows) {
            Map<String, Object> inning = new LinkedHashMap<>();
            inning.put("inning", text(score, "inning"));
            inning.put("runs", number(score, "r"));
            inning.put("wickets", number(score, "w"));
            inning.put("overs", text(score, "o"));
            scores.add(inning);
        }
        match.put("scores", scores);
        return match;
    }

    private String text(JsonNode node, String field) { return node.path(field).isMissingNode() || node.path(field).isNull() ? "" : node.path(field).asText(""); }
    private int number(JsonNode node, String field) { return node.path(field).asInt(0); }
    private List<String> strings(JsonNode node) {
        List<String> values = new ArrayList<>();
        if (node.isArray()) node.forEach(value -> values.add(value.asText()));
        return values;
    }
    private Map<String, Object> response(Snapshot snapshot, boolean stale) {
        return Map.of("configured", true, "matches", snapshot.matches(), "updatedAt", snapshot.fetchedAt().toString(), "stale", stale);
    }
    private record Snapshot(List<Map<String, Object>> matches, Instant fetchedAt) {}
}
