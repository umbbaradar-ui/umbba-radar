-- ============================================
-- 027: 추천 노출(무료 상단 고정) 시작 시각 (2026-12-17, C627)
--   posts.pinned_until(끝나는 시각, 001부터 있음)만으로는 '언제부터 고정했나'를 몰라
--   /admin/business?tab=cards 의 "추천 노출 1주 = 원문 클릭 N" 이 추정치가 된다.
--   → 시작 시각 1칸만 추가. 새 이벤트·새 테이블 없음.
-- 재실행 안전(IF NOT EXISTS). 미적용이어도 화면은 동작한다(시작일을 추정으로 표시).
-- ============================================

ALTER TABLE posts
  ADD COLUMN IF NOT EXISTS pinned_from TIMESTAMPTZ;

COMMENT ON COLUMN posts.pinned_from IS
  '추천 노출(무료 상단 고정) 시작 시각 — /admin/business 업체 카드 성과에서 켤 때 기록. pinned_until 과 짝';
