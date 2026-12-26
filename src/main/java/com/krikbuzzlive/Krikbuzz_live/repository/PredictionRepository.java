package com.krikbuzzlive.Krikbuzz_live.repository;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PredictionRepository extends JpaRepository<Prediction, Long> {
    boolean existsByMatchIdAndInningsAndOverNumberAndUserId(String matchId, int innings, int over, long userId);
    List<Prediction> findByMatchIdAndPointsIsNull(String matchId);
    List<Prediction> findByMatchId(String matchId);
}
