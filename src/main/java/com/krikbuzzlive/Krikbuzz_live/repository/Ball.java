package com.krikbuzzlive.Krikbuzz_live.repository;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name="balls", indexes=@Index(name="idx_ball_match_seq", columnList="matchId,seq"))
public class Ball {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long seq;
    @Column(nullable=false) public String matchId = "demo";
    public int innings;
    @Column(name="over_number") public int over;
    @Column(name="ball_number") public int ball;
    public int runs;
    public int extras;
    public boolean legal;
    public boolean wicket;
    public String batter;
    public String bowler;
    @Column(length=1000) public String commentary;
    @Column(name="recorded_at") public Instant time;
}
