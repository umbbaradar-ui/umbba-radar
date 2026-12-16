// ============================================
// 같은 브랜드·같은 제품 중복 카드 가드 (2026-12-04 와이프)
// "같은 브랜드의 같은 제품의 동일한 카드가 아예 뜨지 않도록" — URL 이 달라 서버 dedup(source_url)을 통과한
// 동일 캠페인(다른 계정 리그램·같은 계정 재게시)을 **결정적 규칙**으로 막는다. 분류·검수(LLM)와 독립.
// 실측 2026-12-04 발행 134건 중 해님 스마트듀오·한일전기 손마사지기·나무뜰 홈바·무아스 무집사 4기가 2장씩 떠 있었다.
// 같은 브랜드의 다른 이벤트(모윰 크리스마스 팔로우 vs 소원 댓글 — 마감 다름·제목 겹침 ≤0.57)는 살린다.
// ============================================

export interface DupComparable {
  id: string;
  title: string | null;
  brand_name: string | null;
  deadline: string | null;
}

export function normBrand(b: string | null | undefined): string {
  return (b ?? "").toLowerCase().replace(/[\s·.\-_()]+/g, "");
}

/** 모집 공통어는 제품 판별에 쓸모가 없어 뺀다 */
const STOP = new Set([
  "체험단", "모집", "서포터즈", "이벤트", "증정", "리뷰어", "모집합니다", "선물", "댓글", "팔로우",
  "기수", "신청", "참여", "당첨", "추첨", "무료", "제공",
]);

export function titleTokens(t: string | null | undefined): Set<string> {
  return new Set(
    (t ?? "")
      .split(/[^0-9A-Za-z가-힣]+/)
      .map((w) => w.toLowerCase())
      .filter((w) => w.length >= 2 && !STOP.has(w))
  );
}

function overlap(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n / Math.min(a.size, b.size);
}

const day = (d: string | null) => (d ? d.slice(0, 10) : null);

/**
 * 같은 브랜드 + 같은 제품(제목 핵심어 겹침)인지.
 *  - 마감일이 같으면 겹침 0.6 이상이면 중복 (같은 캠페인 리그램이 제목을 조금 다르게 뽑는 경우)
 *  - 마감일이 다르거나 없으면 겹침 1.0(핵심어가 한쪽에 다 들어 있음)일 때만 중복 — 재모집(다른 기간)은 살린다
 */
export function isSameProductCard(a: DupComparable, b: DupComparable): boolean {
  if (a.id === b.id) return false;
  const ba = normBrand(a.brand_name);
  if (!ba || ba !== normBrand(b.brand_name)) return false;
  const ov = overlap(titleTokens(a.title), titleTokens(b.title));
  const da = day(a.deadline), db = day(b.deadline);
  if (da && db && da === db) return ov >= 0.6; // 0.5 는 같은 제품의 다른 이벤트까지 걸림(페르바도 캡슐세제 릴스 체험단 vs 신제품 증정, 와이프 확인 12/4)
  if (da && db && da !== db) return false;
  return ov >= 1;
}

/** pool(이미 떠 있는 카드) 중 card 와 같은 제품 카드 1건 — 없으면 null */
export function findSameProduct<T extends DupComparable>(card: DupComparable, pool: T[]): T | null {
  for (const p of pool) if (isSameProductCard(card, p)) return p;
  return null;
}
