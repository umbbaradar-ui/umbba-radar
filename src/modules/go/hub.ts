// ============================================
// /go — 인스타 프로필 링크 1개짜리 '이번 주 링크' 허브 (서버 전용, C332)
//
// 정본 기획: work 30-umbba/엄빠레이더/수익화/패치-유입/README-go.md
// - 이번 주 3칸은 go.json 1개만 바꾸면 바뀐다. go.json 은 M6 go_week.py 가 매주 만든다
//   (그 주 릴스·이슈레이더·가이드 카드뉴스 주제 → 가이드 slug, 못 고르면 guide:null = 그 칸 비움).
// - 출산·육아 준비 체크 4편은 affiliate.ts 에 카드가 있는 편이다. 광고 표기는 카드 원본 규칙 그대로:
//   그 편에 제휴 링크가 1개라도 있으면(hasAffiliateLinks) 이 허브 칸에도 '광고' 배지를 붙이고,
//   0개(체크리스트 모드)면 배지 없음. 허브 자체에는 제휴 링크가 없다(전부 내부 링크).
// - 모든 링크에 utm_source=ig&utm_medium=bio&utm_content={주차}-{slot}.
//   이동한 페이지의 기존 이벤트(aff_impression·prep_check 등)는 /api/track 이 Referer(=utm 붙은 URL)를
//   함께 저장하므로 인스타 프로필발로 귀속된다. 새 테이블·새 수집 없음.
// - 가이드가 아직 배포 안 된 slug(getGuide 없음)는 칸째로 숨긴다.
// - go.json 이 2주 넘게 안 바뀌면 '이번 주' 칸을 숨긴다(지난 주제를 이번 주라고 말하지 않게).
// ============================================

import { getGuideAffiliate, hasAffiliateLinks } from "@/modules/guide/affiliate";
import { getGuide } from "@/modules/guide/service";
import raw from "./go.json";

export const GO_UTM_SOURCE = "ig";
export const GO_UTM_MEDIUM = "bio";

/** 체크 카드 4편 — affiliate.ts 의 편 순서(출산 전 → 출산 → 이유식 → 어린이집) */
export const GO_CARD_SLUGS = [
  "birth-prep-list",
  "before-birth-todo",
  "weaning-start",
  "daycare-entry-prep",
] as const;

/** go.json 이 이 일수보다 오래되면 '이번 주' 칸을 숨긴다 */
export const GO_STALE_DAYS = 14;

const SLOT_RE = /^[a-z][a-z0-9]{0,7}$/;
const SLUG_RE = /^[a-z0-9-]{1,64}$/;
const WEEK_RE = /^\d{4}w\d{2}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface GoWeekSlot {
  slot: string;
  when: string;
  said: string;
  slug: string;
  title: string;
  href: string;
}

export interface GoCard {
  slot: string;
  slug: string;
  title: string;
  guideTitle: string;
  href: string;
  /** 그 편 카드에 제휴 링크가 있으면 true → 허브 칸에도 '광고' 배지 */
  sponsored: boolean;
}

export interface GoHub {
  week: string;
  weekStart: string | null;
  stale: boolean;
  thisWeek: GoWeekSlot[];
  cards: GoCard[];
  appHref: string;
}

interface RawSlot {
  slot?: unknown;
  when?: unknown;
  said?: unknown;
  guide?: unknown;
}

interface RawGo {
  week?: unknown;
  weekStart?: unknown;
  slots?: unknown;
}

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

/** 내부 경로에 허브 utm 을 붙인다. utm_content = {주차}-{slot} */
export function goHref(path: string, week: string, slot: string): string {
  const p = new URLSearchParams({
    utm_source: GO_UTM_SOURCE,
    utm_medium: GO_UTM_MEDIUM,
    utm_content: `${week}-${slot}`,
  });
  return `${path}?${p.toString()}`;
}

/** weekStart(YYYY-MM-DD, KST 월요일)가 now 기준 GO_STALE_DAYS 일보다 오래됐으면 true */
export function isStale(weekStart: string | null, now: Date): boolean {
  if (!weekStart) return true;
  const start = Date.parse(`${weekStart}T00:00:00+09:00`);
  if (Number.isNaN(start)) return true;
  return now.getTime() - start > GO_STALE_DAYS * 86_400_000;
}

/**
 * go.json(또는 시험용 데이터) → 화면 데이터. 잘못된 칸은 조용히 뺀다 — 허브가 깨지지 않는 게 우선.
 * guideExists·cardOf 는 시험에서 바꿔 끼운다.
 */
export function buildGoHub(
  data: unknown = raw,
  now: Date = new Date(),
  deps: {
    guideTitle?: (slug: string) => string | null;
    cardOf?: (slug: string) => { title: string; sponsored: boolean } | null;
  } = {}
): GoHub {
  const guideTitle = deps.guideTitle ?? ((slug: string) => getGuide(slug)?.title ?? null);
  const cardOf =
    deps.cardOf ??
    ((slug: string) => {
      const a = getGuideAffiliate(slug);
      return a ? { title: a.title ?? "출산 준비물 체크", sponsored: hasAffiliateLinks(a) } : null;
    });

  const d = (data && typeof data === "object" ? data : {}) as RawGo;
  const weekRaw = str(d.week, 16);
  const week = WEEK_RE.test(weekRaw) ? weekRaw : "nowk";
  const wsRaw = str(d.weekStart, 10);
  const weekStart = DATE_RE.test(wsRaw) ? wsRaw : null;
  const stale = isStale(weekStart, now);

  const thisWeek: GoWeekSlot[] = [];
  const seen = new Set<string>();
  if (!stale && Array.isArray(d.slots)) {
    for (const s of d.slots.slice(0, 3) as RawSlot[]) {
      const slot = str(s?.slot, 8);
      const slug = str(s?.guide, 64);
      if (!SLOT_RE.test(slot) || !SLUG_RE.test(slug) || seen.has(slug)) continue;
      const title = guideTitle(slug);
      if (!title) continue; // 아직 배포 안 된 가이드 — 칸째로 숨김
      seen.add(slug);
      thisWeek.push({
        slot,
        when: str(s.when, 20),
        said: str(s.said, 60),
        slug,
        title,
        href: goHref(`/guide/${slug}`, week, slot),
      });
    }
  }

  const cards: GoCard[] = [];
  GO_CARD_SLUGS.forEach((slug, i) => {
    const gt = guideTitle(slug);
    const card = cardOf(slug);
    if (!gt || !card) return;
    const slot = `c${i + 1}`;
    cards.push({ slot, slug, title: card.title, guideTitle: gt, href: goHref(`/guide/${slug}`, week, slot), sponsored: card.sponsored });
  });

  return { week, weekStart, stale, thisWeek, cards, appHref: goHref("/", week, "app") };
}
