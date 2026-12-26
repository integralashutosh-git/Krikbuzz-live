package com.krikbuzzlive.Krikbuzz_live.controller;

import com.krikbuzzlive.Krikbuzz_live.service.MatchService;
import com.krikbuzzlive.Krikbuzz_live.service.CricketDataService;
import com.krikbuzzlive.Krikbuzz_live.service.Security;
import jakarta.servlet.http.HttpServletRequest;
import java.util.List;
import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@Profile("match")
@RequestMapping("/api/matches")
public class MatchController {
    private final MatchService match;
    private final Security security;
    private final CricketDataService cricketData;
    public MatchController(MatchService match, Security security, CricketDataService cricketData) { this.match = match; this.security = security; this.cricketData = cricketData; }
    @GetMapping("/live") Map<String, Object> liveMatches() { return cricketData.currentMatches(); }
    @GetMapping List<Map<String, Object>> matches() {
        return List.of(Map.of("id", "demo", "status", "LIVE", "teamA", "India", "teamB", "Australia", "score", match.score()));
    }
    @GetMapping("/{id}") Map<String, Object> one(@PathVariable String id) {
        check(id); return matches().get(0);
    }
    @GetMapping("/{id}/score") Map<String, Object> score(@PathVariable String id) { check(id); return match.score(); }
    @GetMapping("/{id}/balls") Map<String, Object> replay(@PathVariable String id, @RequestParam(defaultValue="0") long since) {
        check(id); return Map.of("balls", match.replay(since).stream().map(match::event).toList());
    }
    @PostMapping("/{id}/simulate") Map<String, Object> simulate(@PathVariable String id, HttpServletRequest request) {
        check(id); security.admin(request); return match.simulate();
    }
    private void check(String id) { if (!"demo".equals(id)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Match not found"); }
}
