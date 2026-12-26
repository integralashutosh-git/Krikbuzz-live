package com.krikbuzzlive.Krikbuzz_live.repository;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name="predictions", uniqueConstraints=@UniqueConstraint(columnNames={"matchId","innings","overNumber","userId"}))
public class Prediction {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
    public String matchId;
    public int innings;
    public int overNumber;
    public long userId;
    public String userName;
    public String bucket;
    public Integer points;
    public Instant createdAt;
}
