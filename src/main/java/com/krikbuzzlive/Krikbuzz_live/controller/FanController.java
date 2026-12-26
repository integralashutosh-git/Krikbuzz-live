package com.krikbuzzlive.Krikbuzz_live.controller;

import com.krikbuzzlive.Krikbuzz_live.service.FanService;
import com.krikbuzzlive.Krikbuzz_live.service.Security;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.web.bind.annotation.*;

@RestController
@Profile("fan")
@RequestMapping("/api/matches/{id}")
public class FanController {
    private final FanService fan;
    private final Security security;
    public FanController(FanService fan, Security security) { this.fan = fan; this.security = security; }

    record PredictionInput(int innings, int over, @NotBlank String bucket) {}
    record ChatInput(@NotBlank @Size(max=500) String text) {}
    record AskInput(@NotBlank @Size(max=300) String question) {}

    @PostMapping("/predictions") Map<String, Object> predict(@PathVariable String id,
            @Valid @RequestBody PredictionInput input, HttpServletRequest request) {
        return fan.predict(id, input.innings(), input.over(), input.bucket(), security.require(request));
    }
    @GetMapping("/leaderboard") List<Map<String, Object>> leaderboard(@PathVariable String id) {
        return fan.leaderboard(id);
    }
    @PostMapping("/chat") Map<String, Object> chat(@PathVariable String id,
            @Valid @RequestBody ChatInput input, HttpServletRequest request) {
        return fan.chat(id, input.text(), security.require(request));
    }
    @GetMapping("/chat") List<Map<String, Object>> recentChat(@PathVariable String id) {
        return fan.recentChat(id);
    }
    @PostMapping("/ask") Map<String, String> ask(@PathVariable String id, @Valid @RequestBody AskInput input) {
        return fan.ask(id, input.question());
    }
}
