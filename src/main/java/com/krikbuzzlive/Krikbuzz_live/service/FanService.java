package com.krikbuzzlive.Krikbuzz_live.service;

import com.krikbuzzlive.Krikbuzz_live.repository.ChatMessage;
import com.krikbuzzlive.Krikbuzz_live.repository.ChatRepository;
import com.krikbuzzlive.Krikbuzz_live.repository.Prediction;
import com.krikbuzzlive.Krikbuzz_live.repository.PredictionRepository;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.beans.factory.ObjectProvider;
import tools.jackson.databind.ObjectMapper;

@Service
@Profile("fan")
public class FanService {
    private final PredictionRepository predictions;
    private final ChatRepository chat;
    private final AiClient ai;
    private final RestClient match;
    private final StringRedisTemplate redis;
    private final ObjectMapper json;
    private final ObjectProvider<MatchSocket> matchSocket;

    public FanService(PredictionRepository predictions, ChatRepository chat, AiClient ai,
                  @Value("${app.match-url}") String matchUrl, StringRedisTemplate redis, ObjectMapper json,
                  ObjectProvider<MatchSocket> matchSocket) {
        this.predictions=predictions; this.chat=chat; this.ai=ai;
        this.match=RestClient.create(matchUrl); this.redis=redis; this.json=json; this.matchSocket=matchSocket;
    }

    public Map<String, Object> predict(String id, int requestedInnings, int requestedOver, String bucket, Security.Identity user) {
        check(id);
        if (!Set.of("0-5", "6-10", "11+").contains(bucket))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid bucket");
        Map<String, Object> score = score();
        int innings = number(score, "innings");
        int currentOver = number(score, "over");
        int currentBall = number(score, "ball");
        int openOver = currentBall == 0 ? currentOver : currentOver + 1;
        if (requestedInnings != innings || requestedOver != openOver)
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Prediction is locked for that over");
        if (predictions.existsByMatchIdAndInningsAndOverNumberAndUserId(id, innings, openOver, user.id()))
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Already predicted this over");
        Prediction p = new Prediction();
        p.matchId=id; p.innings=innings; p.overNumber=openOver; p.userId=user.id();
        p.userName=user.name(); p.bucket=bucket; p.createdAt=Instant.now();
        try { predictions.saveAndFlush(p); }
        catch (DataIntegrityViolationException e) { throw new ResponseStatusException(HttpStatus.CONFLICT, "Already predicted this over"); }
        return Map.of("accepted", true, "id", p.id, "innings", innings, "over", openOver, "bucket", p.bucket);
    }

    public synchronized List<Map<String, Object>> leaderboard(String id) {
        check(id); scoreCompleted();
        Map<Long, Leader> totals = new HashMap<>();
        for (Prediction p : predictions.findByMatchId(id)) {
            Leader l = totals.computeIfAbsent(p.userId, key -> new Leader(p.userName));
            l.points += p.points == null ? 0 : p.points;
            l.correct += p.points != null && p.points == 10 ? 1 : 0;
            l.predictions++;
        }
        return totals.entrySet().stream().sorted((a,b) -> Integer.compare(b.getValue().points,a.getValue().points))
                .limit(50).map(e -> Map.<String,Object>of("userId",e.getKey(),"name",e.getValue().name,
                        "points",e.getValue().points,"correct",e.getValue().correct,
                        "predictions",e.getValue().predictions)).toList();
    }
    private static class Leader { String name; int points,correct,predictions; Leader(String name){this.name=name;} }

    public Map<String,Object> chat(String id, String messageText, Security.Identity user) {
        check(id);
        String text = messageText.trim();
        if (text.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Message cannot be empty");
        if (chat.countByUserIdAndCreatedAtAfter(user.id(), Instant.now().minusSeconds(10)) >= 5)
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Maximum 5 messages per 10 seconds");
        if (ai.abusive(text)) throw new ResponseStatusException(HttpStatus.UNPROCESSABLE_ENTITY, "Message blocked by moderation");
        ChatMessage message = new ChatMessage();
        message.matchId=id; message.userId=user.id(); message.name=user.name(); message.text=text; message.createdAt=Instant.now();
        chat.save(message);
        Map<String,Object> event=chatEvent(message);
        MatchSocket localSocket=matchSocket.getIfAvailable();
        if (localSocket != null) localSocket.publish(event);
        else try { redis.convertAndSend("match:demo", json.writeValueAsString(event)); } catch (Exception ignored) { }
        return event;
    }

    public List<Map<String,Object>> recentChat(String id) {
        check(id);
        List<ChatMessage> rows=chat.findTop50ByMatchIdOrderByCreatedAtDesc(id);
        Collections.reverse(rows);
        return rows.stream().map(this::chatEvent).toList();
    }

    public Map<String,String> ask(String id, String question) {
        check(id);
        Map<String,Object> score=score();
        String q=question.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9. ]", " ").replaceAll("\\s+", " ").trim();
        String intent = intent(q);
        if (intent == null) intent = ai.classifyQuestion(question);
        String answer;
        if ("SCORE".equals(intent)) {
            answer="The score is " + score.get("runs") + "/" + score.get("wickets") + " after " + score.get("overs") + " overs.";
        } else if ("RATE".equals(intent)) {
            answer="The current run rate is " + score.get("runRate") + ".";
        } else if ("WICKETS".equals(intent)) {
            answer="The batting side has lost " + score.get("wickets") + " wickets.";
        } else if ("OVERS".equals(intent)) {
            answer="The innings is " + score.get("overs") + " overs complete.";
        } else if ("TOP_SCORER".equals(intent)) {
            Map<String,Integer> batting=new HashMap<>();
            for (Map<String,Object> b : ballData()) if (number(b,"innings") == number(score,"innings"))
                batting.merge(String.valueOf(b.get("batter")),number(b,"runs"),Integer::sum);
            answer=batting.entrySet().stream().max(Map.Entry.comparingByValue())
                    .map(e -> e.getKey() + " is the top scorer with " + e.getValue() + " runs in this innings.")
                    .orElse("I cannot answer that from the match data yet.");
        } else if ("LAST_BALL".equals(intent)) {
            List<Map<String,Object>> data=ballData();
            answer=data.isEmpty() ? "No delivery has been recorded yet." : String.valueOf(data.get(data.size()-1).get("commentary"));
        } else if ("LAST_OVER".equals(intent)) {
            List<Map<String,Object>> data=ballData();
            if (data.isEmpty()) answer="No delivery has been recorded yet.";
            else {
                Map<String,Object> last=data.get(data.size()-1);
                int innings=number(last,"innings"), over=number(last,"over");
                List<Map<String,Object>> deliveries=data.stream().filter(b -> number(b,"innings")==innings && number(b,"over")==over).toList();
                int total=deliveries.stream().mapToInt(b -> number(b,"runs")+number(b,"extras")).sum();
                long wickets=deliveries.stream().filter(b -> Boolean.TRUE.equals(b.get("wicket"))).count();
                answer="Innings " + innings + ", over " + (over+1) + " has " + total + " runs and " + wickets + " wickets so far.";
            }
        } else if ("LATEST_BATTER".equals(intent) || "LATEST_BOWLER".equals(intent)) {
            List<Map<String,Object>> data=ballData();
            if (data.isEmpty()) answer="No delivery has been recorded yet.";
            else {
                Map<String,Object> last=data.get(data.size()-1);
                String field="LATEST_BATTER".equals(intent) ? "batter" : "bowler";
                answer="The most recently recorded " + ("batter".equals(field) ? "batter" : "bowler") + " is " + last.get(field) + ".";
            }
        } else {
            answer="I can answer from stored match data: current score, wickets, overs, run rate, top scorer, latest recorded batter or bowler, last over, and last ball.";
        }
        return Map.of("answer",answer);
    }

    private String intent(String q) {
        if (q.contains("top scorer") || q.contains("most runs") || q.contains("highest scorer") || q.contains("leading batter")) return "TOP_SCORER";
        if (q.contains("last ball") || q.contains("latest ball") || q.contains("last delivery") || q.contains("latest delivery") || q.equals("what happened")) return "LAST_BALL";
        if (q.contains("last over") || q.contains("latest over") || q.contains("previous over")) return "LAST_OVER";
        if (q.contains("run rate") || q.contains("scoring rate") || q.equals("crr") || q.contains("rate")) return "RATE";
        if (q.contains("wicket") || q.contains("wickets") || q.contains("outs") || q.contains("dismissed")) return "WICKETS";
        if (q.contains("overs") || q.contains("over completed") || q.contains("over bowled")) return "OVERS";
        if (q.contains("bowler") || q.contains("bowling")) return "LATEST_BOWLER";
        if (q.contains("batter") || q.contains("batsman") || q.contains("who is batting")) return "LATEST_BATTER";
        if (q.contains("score") || q.contains("how many runs") || q.contains("runs scored") || q.contains("total runs")) return "SCORE";
        return null;
    }

    @Scheduled(fixedDelay=5000, initialDelay=5000) void scheduledScoring() { try { scoreCompleted(); } catch (Exception ignored) { } }

    private synchronized void scoreCompleted() {
        List<Prediction> open=predictions.findByMatchIdAndPointsIsNull("demo");
        if (open.isEmpty()) return;
        Map<String, List<Map<String,Object>>> byOver=new HashMap<>();
        for (Map<String,Object> ball : ballData()) {
            String key=number(ball,"innings")+":"+number(ball,"over");
            byOver.computeIfAbsent(key,k->new ArrayList<>()).add(ball);
        }
        for (Prediction p : open) {
            List<Map<String,Object>> deliveries=byOver.getOrDefault(p.innings+":"+p.overNumber,List.of());
            if (deliveries.stream().filter(b->Boolean.TRUE.equals(b.get("legal"))).count()<6) continue;
            int total=deliveries.stream().mapToInt(b->number(b,"runs")+number(b,"extras")).sum();
            int actual=total<=5 ? 0 : total<=10 ? 1 : 2;
            int guessed=List.of("0-5","6-10","11+").indexOf(p.bucket);
            p.points=actual==guessed ? 10 : Math.abs(actual-guessed)==1 ? 3 : 0;
            predictions.save(p);
        }
    }

    private Map<String,Object> chatEvent(ChatMessage m) {
        return Map.of("type","chat","id",m.id,"matchId",m.matchId,"name",m.name,"text",m.text,"time",m.createdAt.toString());
    }
    @SuppressWarnings("unchecked") private Map<String,Object> score() {
        return match.get().uri("/api/matches/demo/score").retrieve().body(Map.class);
    }
    @SuppressWarnings("unchecked") private List<Map<String,Object>> ballData() {
        Map<String,Object> response=match.get().uri("/api/matches/demo/balls?since=0").retrieve().body(Map.class);
        return response == null ? List.of() : (List<Map<String,Object>>)response.get("balls");
    }
    private int number(Map<String,Object> values,String key) { return ((Number)values.getOrDefault(key,0)).intValue(); }
    private void check(String id) { if (!"demo".equals(id)) throw new ResponseStatusException(HttpStatus.NOT_FOUND,"Match not found"); }
}
