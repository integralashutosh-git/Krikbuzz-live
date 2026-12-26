package com.krikbuzzlive.Krikbuzz_live.repository;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name="chat_messages", indexes=@Index(name="idx_chat_match_time", columnList="matchId,createdAt"))
public class ChatMessage {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
    public String matchId;
    public long userId;
    public String name;
    @Column(length=500) public String text;
    public Instant createdAt;
}
