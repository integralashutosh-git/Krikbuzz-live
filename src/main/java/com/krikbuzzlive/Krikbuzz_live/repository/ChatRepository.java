package com.krikbuzzlive.Krikbuzz_live.repository;

import java.time.Instant;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ChatRepository extends JpaRepository<ChatMessage, Long> {
    long countByUserIdAndCreatedAtAfter(long userId, Instant cutoff);
    List<ChatMessage> findTop50ByMatchIdOrderByCreatedAtDesc(String matchId);
}
