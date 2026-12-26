package com.krikbuzzlive.Krikbuzz_live.service;

import com.krikbuzzlive.Krikbuzz_live.repository.Ball;
import com.krikbuzzlive.Krikbuzz_live.repository.BallRepository;
import tools.jackson.databind.ObjectMapper;
import java.net.URI;
import java.util.*;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.connection.Message;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.*;
import org.springframework.web.socket.config.annotation.EnableWebSocket;
import org.springframework.web.socket.config.annotation.WebSocketConfigurer;
import org.springframework.web.socket.config.annotation.WebSocketHandlerRegistry;
import org.springframework.web.socket.handler.TextWebSocketHandler;

@Component
@Profile("match")
class MatchSocket extends TextWebSocketHandler {
    private final Object monitor = new Object();
    private final Map<WebSocketSession, Long> sessions = new HashMap<>();
    private final ObjectMapper json;
    private final BallRepository balls;
    private final StringRedisTemplate redis;
    private final boolean redisEnabled;

    MatchSocket(ObjectMapper json, BallRepository balls, StringRedisTemplate redis,
            @Value("${app.redis-listener-enabled:true}") boolean redisEnabled) {
        this.json = json; this.balls = balls; this.redis = redis; this.redisEnabled = redisEnabled;
    }

    @Override public void afterConnectionEstablished(WebSocketSession session) throws Exception {
        URI uri = session.getUri();
        Map<String, String> params = new HashMap<>();
        if (uri != null && uri.getRawQuery() != null) for (String part : uri.getRawQuery().split("&")) {
            String[] pair = part.split("=", 2);
            params.put(java.net.URLDecoder.decode(pair[0], java.nio.charset.StandardCharsets.UTF_8),
                    pair.length == 2 ? java.net.URLDecoder.decode(pair[1], java.nio.charset.StandardCharsets.UTF_8) : "");
        }
        if (!"demo".equals(params.get("matchId"))) { session.close(CloseStatus.BAD_DATA); return; }
        long since;
        try { since = Long.parseLong(params.getOrDefault("since", "0")); }
        catch (NumberFormatException e) { session.close(CloseStatus.BAD_DATA); return; }
        synchronized (monitor) {
            long last = Math.max(0, since);
            for (Ball ball : balls.findByMatchIdAndSeqGreaterThanOrderBySeqAsc("demo", Math.max(0, since))) {
                session.sendMessage(new TextMessage(json.writeValueAsString(toEvent(ball))));
                last = ball.seq;
            }
            sessions.put(session, last);
        }
    }

    @Override public void afterConnectionClosed(WebSocketSession session, CloseStatus status) {
        synchronized (monitor) { sessions.remove(session); }
    }
    @Override public void handleTransportError(WebSocketSession session, Throwable error) {
        synchronized (monitor) { sessions.remove(session); }
        try { session.close(); } catch (Exception ignored) { }
    }

    void publish(Map<String, Object> event) {
        if (!redisEnabled) { broadcast(jsonString(event)); return; }
        try { redis.convertAndSend("match:demo", json.writeValueAsString(event)); }
        catch (Exception e) { broadcast(jsonString(event)); }
    }
    private String jsonString(Map<String, Object> event) {
        try { return json.writeValueAsString(event); } catch (Exception e) { throw new IllegalStateException(e); }
    }
    void broadcast(String payload) {
        synchronized (monitor) {
            long sequence = -1;
            try {
                var event = json.readTree(payload);
                if ("ball".equals(event.path("type").asText())) sequence = event.path("seq").asLong();
            } catch (Exception ignored) { }
            Iterator<Map.Entry<WebSocketSession, Long>> iterator = sessions.entrySet().iterator();
            while (iterator.hasNext()) {
                Map.Entry<WebSocketSession, Long> entry = iterator.next();
                WebSocketSession session = entry.getKey();
                try {
                    if (!session.isOpen()) { iterator.remove(); continue; }
                    if (sequence > 0 && sequence <= entry.getValue()) continue;
                    session.sendMessage(new TextMessage(payload));
                    if (sequence > 0) entry.setValue(sequence);
                }
                catch (Exception e) { iterator.remove(); try { session.close(); } catch (Exception ignored) { } }
            }
        }
    }
    private Map<String, Object> toEvent(Ball b) {
        Map<String, Object> event = new LinkedHashMap<>();
        event.put("type", "ball"); event.put("seq", b.seq); event.put("matchId", b.matchId);
        event.put("innings", b.innings); event.put("over", b.over); event.put("ball", b.ball);
        event.put("runs", b.runs); event.put("extras", b.extras); event.put("legal", b.legal);
        event.put("wicket", b.wicket); event.put("batter", b.batter); event.put("bowler", b.bowler);
        event.put("commentary", b.commentary); event.put("time", b.time.toString());
        return event;
    }
}

@Configuration
@Profile("match")
@EnableWebSocket
class SocketConfig implements WebSocketConfigurer {
    private final MatchSocket socket;
    SocketConfig(MatchSocket socket) { this.socket = socket; }
    @Override public void registerWebSocketHandlers(WebSocketHandlerRegistry registry) {
        registry.addHandler(socket, "/ws").setAllowedOriginPatterns("*");
    }
    @Bean @ConditionalOnProperty(name="app.redis-listener-enabled", havingValue="true", matchIfMissing=true)
    RedisMessageListenerContainer redisListeners(RedisConnectionFactory factory, MatchSocket socket) {
        RedisMessageListenerContainer container = new RedisMessageListenerContainer();
        container.setConnectionFactory(factory);
        container.addMessageListener((Message message, byte[] pattern) ->
                socket.broadcast(new String(message.getBody(), java.nio.charset.StandardCharsets.UTF_8)),
                new ChannelTopic("match:demo"));
        return container;
    }
}
