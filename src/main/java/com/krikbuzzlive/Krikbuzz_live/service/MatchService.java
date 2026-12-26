package com.krikbuzzlive.Krikbuzz_live.service;

import com.krikbuzzlive.Krikbuzz_live.repository.Ball;
import com.krikbuzzlive.Krikbuzz_live.repository.BallRepository;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

@Service
@Profile("match")
public class MatchService {
    private final BallRepository balls;
    private final MatchSocket socket;
    private final AiClient ai;
    private final boolean simulatorEnabled;
    MatchService(BallRepository balls, MatchSocket socket, AiClient ai,
            @Value("${SIMULATOR_ENABLED:true}") boolean simulatorEnabled) {
        this.balls = balls; this.socket = socket; this.ai = ai; this.simulatorEnabled = simulatorEnabled;
    }

    public List<Ball> replay(long since) { return balls.findByMatchIdAndSeqGreaterThanOrderBySeqAsc("demo", Math.max(0, since)); }

    public Map<String, Object> score() {
        Ball latest = balls.findTopByMatchIdOrderBySeqDesc("demo").orElse(null);
        int innings = latest == null ? 1 : latest.innings;
        List<Ball> current = balls.findByMatchIdAndInningsOrderBySeqAsc("demo", innings);
        int runs = current.stream().mapToInt(b -> b.runs + b.extras).sum();
        long wickets = current.stream().filter(b -> b.wicket).count();
        long legal = current.stream().filter(b -> b.legal).count();
        double rate = legal == 0 ? 0 : Math.round(runs * 600.0 / legal) / 100.0;
        return Map.of("runs", runs, "wickets", wickets, "overs", (legal / 6) + "." + (legal % 6),
                "runRate", rate, "balls", latest == null ? 0 : latest.seq, "seq", latest == null ? 0 : latest.seq,
                "innings", innings, "over", (int)(legal / 6), "ball", (int)(legal % 6));
    }

    public synchronized Map<String, Object> simulate() {
        Ball latest = balls.findTopByMatchIdOrderBySeqDesc("demo").orElse(null);
        int innings = latest == null ? 1 : latest.innings;
        List<Ball> current = balls.findByMatchIdAndInningsOrderBySeqAsc("demo", innings);
        long legalCount = current.stream().filter(b -> b.legal).count();
        long wickets = current.stream().filter(b -> b.wicket).count();
        if (legalCount >= 120 || wickets >= 10) {
            innings++;
            legalCount = 0;
        }
        int choice = ThreadLocalRandom.current().nextInt(100);
        Ball ball = new Ball();
        ball.innings = innings;
        ball.over = (int)(legalCount / 6);
        ball.ball = (int)(legalCount % 6) + 1;
        ball.legal = choice >= 7;
        ball.extras = ball.legal ? 0 : 1;
        ball.wicket = choice >= 93;
        ball.runs = ball.wicket || !ball.legal ? 0 : choice < 35 ? 0 : choice < 62 ? 1 : choice < 75 ? 2 : choice < 90 ? 4 : 6;
        ball.batter = innings % 2 == 1 ? "Rohit Sharma" : "Travis Head";
        ball.bowler = innings % 2 == 1 ? "Pat Cummins" : "Jasprit Bumrah";
        ball.time = Instant.now();
        ball.commentary = ball.wicket ? "Wicket! " + ball.batter + " is dismissed." : !ball.legal ?
                "Wide ball. One extra run added." : ball.runs == 0 ? "Dot ball. No run scored." :
                ball.runs == 4 ? "Four! " + ball.batter + " finds the boundary." :
                ball.runs == 6 ? "Six! " + ball.batter + " clears the rope." :
                ball.runs + " run" + (ball.runs == 1 ? "" : "s") + " for " + ball.batter + ".";
        balls.saveAndFlush(ball);
        Map<String, Object> event = event(ball);
        event.put("score", score());
        socket.publish(event);
        ai.commentary(ball, text -> {
            ball.commentary = text;
            balls.save(ball);
            socket.publish(Map.of("type", "commentary", "seq", ball.seq, "matchId", "demo", "commentary", text));
        });
        return event;
    }

    public Map<String, Object> event(Ball b) {
        Map<String, Object> event = new LinkedHashMap<>();
        event.put("type", "ball"); event.put("seq", b.seq); event.put("matchId", b.matchId);
        event.put("innings", b.innings); event.put("over", b.over); event.put("ball", b.ball);
        event.put("runs", b.runs); event.put("extras", b.extras); event.put("legal", b.legal);
        event.put("wicket", b.wicket); event.put("batter", b.batter); event.put("bowler", b.bowler);
        event.put("commentary", b.commentary); event.put("time", b.time.toString());
        return event;
    }

    @Scheduled(fixedDelayString="${SIMULATOR_DELAY_MS:2500}", initialDelay=2500)
    void tick() { if (simulatorEnabled) simulate(); }
}
