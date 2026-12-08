-- ============================================
-- 025: 푸시 발송 가동 (2026-12-08)
--   1) push_subscriptions.categories — 사용자가 켠 알림 종류(서버 동기화, cron이 읽음)
--   2) push_send_log — 발송 기록·중복 방지(같은 날 같은 종류 1번)
-- IF NOT EXISTS 라 재실행 안전.
-- ============================================

ALTER TABLE push_subscriptions
  ADD COLUMN IF NOT EXISTS categories TEXT[] NOT NULL
  DEFAULT ARRAY['deadline','new','my_child','tips']::TEXT[];

CREATE TABLE IF NOT EXISTS push_send_log (
  id          BIGSERIAL PRIMARY KEY,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,              -- 'morning' | 'evening' | 'test'
  ref_key     TEXT NOT NULL,              -- KST 날짜(YYYY-MM-DD) 등
  title       TEXT,
  body        TEXT,
  item_count  INT NOT NULL DEFAULT 0,
  sent        INT NOT NULL DEFAULT 0,     -- 성공한 기기 수
  failed      INT NOT NULL DEFAULT 0,
  gone        INT NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, ref_key)
);

CREATE INDEX IF NOT EXISTS idx_push_send_log_user_kind
  ON push_send_log(user_id, kind, created_at DESC);

-- 서버(service_role)만 읽고 쓴다. 일반 사용자 접근 없음.
ALTER TABLE push_send_log ENABLE ROW LEVEL SECURITY;

-- 사용자별 마지막 방문 시각(최근 30일 events) — cron이 '오늘 이미 봤으면 아침 알림 생략'·
-- '오래 안 온 사람은 주 1회' 판단에 쓴다. 행 전체를 끌어오지 않게 DB에서 집계(egress 절약).
CREATE OR REPLACE FUNCTION push_last_visits(uids UUID[])
RETURNS TABLE (user_id UUID, last_at TIMESTAMPTZ)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT e.user_id, MAX(e.created_at) AS last_at
  FROM events e
  WHERE e.user_id = ANY(uids)
    AND e.created_at > now() - INTERVAL '30 days'
    AND e.event_name NOT LIKE 'ops_%'
    AND e.event_name NOT LIKE 'push_%'
  GROUP BY e.user_id;
$$;

REVOKE ALL ON FUNCTION push_last_visits(UUID[]) FROM PUBLIC, anon, authenticated;
