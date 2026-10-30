-- ============================================
-- 026: ops_runs — 운영 작업 하루 1행 로그 (2026-10-31 C28 초안 → 2026-12-13 C624 재적층: 025는 push_delivery가 씀)
--
-- 왜: autoPublishReviewedPosts 결과(발행·가드 skip·실패)가 cron 응답·콘솔에만 남아
--     사후 집계가 posts.ai_review_note 흔적에 의존했다(경품가드 7일 실측 2026-10-12).
-- 무엇: (job, run_date KST) 당 1행. 같은 날 여러 번 돌면(매시 5분 cron/publish·09:00 notify-deadline·어드민 수동 POST — 하루 약 25회) run_count +1,
--       '한 일'(published·archived·skipped_offline_prize)은 합산, '대기열 상태'(candidates·skipped_unknown_deadline·
--       skipped_no_thumb·manual_candidates)는 마지막 실행 값. detail JSONB 에 차단 카드 목록(id 중복 제거) 등.
-- 쓰기: 앱 서버(service_role)만. 기록 실패는 무시(best-effort) — 테이블이 없어도 자동발행은 그대로 돈다.
-- ============================================

CREATE TABLE IF NOT EXISTS ops_runs (
  job                TEXT        NOT NULL,              -- 'auto_publish' (이후 다른 운영 작업도 같은 표에)
  run_date           DATE        NOT NULL,              -- KST 날짜
  run_count          INTEGER     NOT NULL DEFAULT 0,
  ok                 BOOLEAN     NOT NULL DEFAULT TRUE, -- 그날 한 번이라도 실패하면 FALSE
  candidates         INTEGER     NOT NULL DEFAULT 0,
  published          INTEGER     NOT NULL DEFAULT 0,
  archived           INTEGER     NOT NULL DEFAULT 0,
  skipped_offline_prize    INTEGER NOT NULL DEFAULT 0,  -- 현장형 경품 가드 차단
  skipped_unknown_deadline INTEGER NOT NULL DEFAULT 0,
  skipped_no_thumb         INTEGER NOT NULL DEFAULT 0,
  manual_candidates        INTEGER NOT NULL DEFAULT 0,
  failures           INTEGER     NOT NULL DEFAULT 0,    -- 오류로 끝난 실행 수
  last_error         TEXT,
  detail             JSONB       NOT NULL DEFAULT '{}'::jsonb, -- {offline_blocked:[{id,title,reason,matched}], dup_blocked:[{id,of}], min_score, enabled, source}
  first_run_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_run_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (job, run_date)
);

CREATE INDEX IF NOT EXISTS idx_ops_runs_date ON ops_runs (run_date DESC);
ALTER TABLE ops_runs ENABLE ROW LEVEL SECURITY; -- 정책 없음 = service_role 전용

COMMENT ON TABLE ops_runs IS '운영 작업 하루 1행 로그 (job, KST run_date). 026';

-- 1주 실측 예시:
--   SELECT run_date, run_count, published, skipped_offline_prize, failures, last_error
--   FROM ops_runs WHERE job = 'auto_publish' ORDER BY run_date DESC LIMIT 7;
