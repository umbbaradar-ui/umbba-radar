// ============================================
// Guide 상수 — 분류 라벨·정렬 순서·날짜 표기
// 클라이언트·서버 양쪽에서 import 가능 (본문 데이터 없음)
// ============================================

import type { StageCategory } from "@/shared/types/post";
import type { GuideCategory } from "./types";

export const GUIDE_SITE_URL = "https://umbba-radar.com";

export const GUIDE_CATEGORY_LABELS: Record<GuideCategory, string> = {
  money: "제도·지원금",
  todo: "준비·체크리스트",
  health: "접종·검진",
  safety: "생활·안전",
  sponsor: "체험단·협찬",
};

export const GUIDE_CATEGORY_ORDER: readonly GuideCategory[] = [
  "money",
  "todo",
  "health",
  "safety",
  "sponsor",
] as const;

/** 가이드 목록의 시기 탭 순서 (전연령 제외 — 가이드는 시기 질문에 답한다) */
export const GUIDE_STAGE_ORDER: readonly StageCategory[] = [
  "pregnancy",
  "newborn",
  "infant",
  "toddler",
  "elementary",
] as const;

/** "2026-10-08" → "2026년 10월 8일" */
export function formatGuideDate(ymd: string): string {
  const [y, m, d] = ymd.split("-").map((v) => Number.parseInt(v, 10));
  if (!y || !m || !d) return ymd;
  return `${y}년 ${m}월 ${d}일`;
}

/** 최종 수정일 = 최종 확인일과 수정일(있으면) 중 늦은 날. YYYY-MM-DD 문자열 비교 */
export function guideModifiedAt(g: { checkedAt: string; updatedAt?: string }): string {
  return g.updatedAt && g.updatedAt > g.checkedAt ? g.updatedAt : g.checkedAt;
}

/** "2026-10-08" → KST 자정 ISO (JSON-LD·sitemap용) */
export function guideDateIso(ymd: string): string {
  return `${ymd}T00:00:00+09:00`;
}

/**
 * 가이드 '화면 진입' 숨김 (2026-12-01 은재·와이프 요청: 글은 지금 필요 없음 — 기능은 유지, 노출만 가림).
 * true 면 홈 허브 줄·막달 준비물 줄·탐색 시기 칩·/go 가이드 칸이 안 보인다.
 * /guide 페이지 자체·sitemap·RSS·llms.txt 는 그대로 → 검색엔진으로 들어오는 길은 살아 있다.
 * 다시 꺼내려면 false 로 바꾸면 끝(나중에 커뮤니티 글처럼 쓸 수 있게 코드 보존).
 */
export const GUIDE_UI_ENTRY_HIDDEN = true;
