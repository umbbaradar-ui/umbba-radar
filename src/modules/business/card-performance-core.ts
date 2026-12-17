// ============================================
// 업체 카드 성과 — 순수 집계 함수 (서버·시험 공용, DB 접근 없음)
//
// 왜 (2026-12-17, C627): 12/16 은재 결정 — 업체 혜택은 사업자등록 전까지 무료 일반 카드 +
//   운영자 재량 '추천 노출(무료 상단 고정)'만. 유료 전환 조건은 "추천 노출 1주 = 원문 클릭 N"을
//   말할 수 있을 때인데, 업체 카드만 골라 고정 기간 안/밖을 나눠 보는 화면이 없었다.
//
// 원칙
//   - 새 계측 이벤트 없음. 기존 card_open(목록에서 누름)·card_click(상세 열림)·
//     source_link_click(원문 신청 링크 누름)만 읽는다.
//   - 업체 카드 판별은 새 컬럼 없이: ① 본문 첫 줄 `[업체 직접 안내 …]` 표기
//     (문의-대응가이드 '카드 등록 실무', mail_to_card.py build_caption) ② 스폰서드 체크(is_sponsored)
//     ③ /business 문의에 적힌 링크와 원문 링크가 같은 카드.
//   - 추천 노출 기간 = [pinned_from, pinned_until]. pinned_from(마이그레이션 027)이 없으면
//     '추천 픽 자리에서 PICK 표시로 눌린 첫 기록' → 그것도 없으면 pinned_until 7일 전으로 추정.
//   - 내부·봇 표식(properties.internal / properties.bot, C360) 행은 뺀다 — 가격 근거 숫자라서.
// ============================================

export const DAY_MS = 24 * 60 * 60 * 1000;
/** 표본 충분 기준 — 업체 카드 3개 이상 + 추천 노출 합계 3주 이상 */
export const MIN_CARDS = 3;
export const MIN_PIN_WEEKS = 3;
/** pinned_from 을 모를 때 쓰는 기본 고정 길이(일) */
export const DEFAULT_PIN_DAYS = 7;

export interface PerfPost {
  id: string;
  title: string;
  brand_name: string | null;
  body: string | null;
  source_url: string;
  status: "draft" | "pending" | "published" | "expired";
  deadline: string | null;
  created_at: string;
  is_sponsored: boolean;
  pinned_until: string | null;
  /** 027 미적용 DB에선 undefined */
  pinned_from?: string | null;
}

export interface PerfEvent {
  event_name: string;
  post_id: string | null;
  created_at: string;
  properties: Record<string, unknown> | null;
}

export type BusinessReason = "label" | "sponsored" | "inquiry";

export const BUSINESS_REASON_LABELS: Record<BusinessReason, string> = {
  label: "본문 첫 줄 '업체 직접 안내'",
  sponsored: "스폰서드 체크",
  inquiry: "업체 문의 링크와 같음",
};

/** 본문 첫 줄(빈 줄 건너뜀)이 `[업체 직접 안내` 로 시작하나 */
const LABEL_RE = /^\s*\[\s*업체\s*직접\s*안내/;

export function firstLine(body: string | null | undefined): string {
  if (!body) return "";
  for (const line of body.split(/\r?\n/)) {
    if (line.trim()) return line.trim();
  }
  return "";
}

export function hasBusinessLabel(body: string | null | undefined): boolean {
  return LABEL_RE.test(firstLine(body));
}

/** 링크 비교용 정규화 — 프로토콜·www·끝 슬래시·#조각·추적 파라미터(utm_*) 무시, 소문자 호스트 */
export function normalizeUrl(u: string | null | undefined): string {
  if (!u) return "";
  try {
    const url = new URL(u.trim());
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const params = [...url.searchParams.entries()]
      .filter(([k]) => !/^utm_/i.test(k))
      .sort(([a], [b]) => a.localeCompare(b));
    const qs = params.length ? "?" + params.map(([k, v]) => `${k}=${v}`).join("&") : "";
    return `${host}${url.pathname.replace(/\/+$/, "")}${qs}`;
  } catch {
    return u.trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/[#].*$/, "").replace(/\/+$/, "");
  }
}

/** 업체 카드면 판별 근거, 아니면 null. inquiryLinks 는 normalizeUrl 된 값 */
export function businessReason(post: PerfPost, inquiryLinks: ReadonlySet<string> = new Set()): BusinessReason | null {
  if (hasBusinessLabel(post.body)) return "label";
  if (post.is_sponsored) return "sponsored";
  const n = normalizeUrl(post.source_url);
  if (n && inquiryLinks.has(n)) return "inquiry";
  return null;
}

/** 표에 보일 업체 이름 — 첫 줄 `]` 뒤 이름 → 브랜드 → "-" */
export function businessName(post: PerfPost): string {
  const line = firstLine(post.body);
  if (LABEL_RE.test(line)) {
    const after = line.replace(/^[^\]]*\]\s*/, "").trim();
    if (after && after.length <= 30) return after;
  }
  return post.brand_name?.trim() || "-";
}

/** 본문 첫 줄의 `메일 MM/DD` 날짜(있으면 'MM/DD') */
export function mailDate(post: PerfPost): string | null {
  const m = firstLine(post.body).match(/메일\s*(\d{1,2}\/\d{1,2})/);
  return m ? m[1] : null;
}

function isNoise(ev: PerfEvent): boolean {
  const p = ev.properties ?? {};
  return p.internal === true || (typeof p.bot === "string" && p.bot.length > 0) || p.bot === true;
}

export interface Window {
  start: number;
  end: number;
}

function overlapMs(a: Window, b: Window): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}

function inWindow(t: number, w: Window | null): boolean {
  return !!w && t >= w.start && t < w.end;
}

export type PinSource = "recorded" | "first_pick_click" | "assumed_7d";

export const PIN_SOURCE_LABELS: Record<PinSource, string> = {
  recorded: "기록",
  first_pick_click: "추정(PICK 첫 클릭)",
  assumed_7d: "추정(끝나는 날 7일 전부터)",
};

export interface CardPerf {
  id: string;
  title: string;
  company: string;
  reason: BusinessReason;
  mailDate: string | null;
  status: PerfPost["status"];
  createdAt: string;
  deadline: string | null;
  /** 카드가 보인 기간(게시~마감/지금) 일수 — 게시 전 카드는 0 */
  liveDays: number;
  pin: { from: string; until: string; source: PinSource; days: number; active: boolean } | null;
  opens: number;
  detailViews: number;
  sourceClicks: number;
  /** 원문 클릭률 = 원문 클릭 / 목록에서 누름 (목록에서 누른 게 0이면 null) */
  sourceRate: number | null;
  pinnedSourceClicks: number;
  normalSourceClicks: number;
  pinnedDays: number;
  normalDays: number;
  /** 추천 픽 자리에서 PICK 표시가 붙은 채 눌린 횟수 — 고정이 실제로 화면에 떴는지 확인용 */
  pickOpensWhilePinned: number;
  topZones: Array<{ zone: string; opens: number }>;
}

export interface PerfSummary {
  cards: number;
  /** 게시된 적 있는(지금 published/expired) 업체 카드 수 */
  liveCards: number;
  pinnedCards: number;
  pinnedWeeks: number;
  normalWeeks: number;
  pinnedClicks: number;
  normalClicks: number;
  /** 추천 노출 중 1주 평균 원문 클릭 (고정 기간 0이면 null) */
  pinnedPerWeek: number | null;
  normalPerWeek: number | null;
  enoughSample: boolean;
  droppedNoise: number;
}

/** 카드가 보인 기간. 게시 전(draft·pending) 카드는 null.
 *  시작 = 등록일(created_at). 게시일 컬럼이 없어 승인 대기 시간이 '일반 노출'에 섞일 수 있음(일반 쪽 평균이 약간 낮게 나옴). */
export function liveWindow(post: PerfPost, now: number): Window | null {
  if (post.status !== "published" && post.status !== "expired") return null;
  const start = Date.parse(post.created_at);
  let end = now;
  if (post.deadline) {
    const d = Date.parse(post.deadline);
    if (!Number.isNaN(d)) end = Math.min(end, d);
  }
  if (Number.isNaN(start) || end <= start) return null;
  return { start, end };
}

/** 추천 노출 기간 — 기록이 있으면 기록, 없으면 추정. live 밖은 잘라낸다 */
export function pinWindow(
  post: PerfPost,
  events: readonly PerfEvent[],
  live: Window | null,
  now: number
): { w: Window; source: PinSource; rawFrom: number; rawUntil: number } | null {
  if (!post.pinned_until) return null;
  const until = Date.parse(post.pinned_until);
  if (Number.isNaN(until)) return null;
  let from: number;
  let source: PinSource;
  const recorded = post.pinned_from ? Date.parse(post.pinned_from) : NaN;
  if (!Number.isNaN(recorded)) {
    from = recorded;
    source = "recorded";
  } else {
    const lookback = until - 14 * DAY_MS;
    const firstPick = events
      .filter(
        (e) =>
          e.event_name === "card_open" &&
          e.post_id === post.id &&
          e.properties?.zone === "editor_pick" &&
          e.properties?.pinned === true
      )
      .map((e) => Date.parse(e.created_at))
      .filter((t) => t >= lookback && t <= until)
      .sort((a, b) => a - b)[0];
    if (firstPick !== undefined) {
      from = firstPick;
      source = "first_pick_click";
    } else {
      from = until - DEFAULT_PIN_DAYS * DAY_MS;
      source = "assumed_7d";
    }
  }
  if (from >= until) return null;
  const raw: Window = { start: from, end: Math.min(until, now) };
  const w: Window = live
    ? { start: Math.max(raw.start, live.start), end: Math.min(raw.end, live.end) }
    : raw;
  if (w.end <= w.start) return null;
  return { w, source, rawFrom: from, rawUntil: until };
}

export function computeCardPerformance(
  posts: readonly PerfPost[],
  events: readonly PerfEvent[],
  opts: { now?: number; inquiryLinks?: ReadonlySet<string> } = {}
): { rows: CardPerf[]; summary: PerfSummary } {
  const now = opts.now ?? Date.now();
  const inquiryLinks = opts.inquiryLinks ?? new Set<string>();

  let droppedNoise = 0;
  const byPost = new Map<string, PerfEvent[]>();
  for (const ev of events) {
    if (!ev.post_id) continue;
    if (isNoise(ev)) {
      droppedNoise++;
      continue;
    }
    const arr = byPost.get(ev.post_id) ?? [];
    arr.push(ev);
    byPost.set(ev.post_id, arr);
  }

  const rows: CardPerf[] = [];
  for (const post of posts) {
    const reason = businessReason(post, inquiryLinks);
    if (!reason) continue;
    const evs = byPost.get(post.id) ?? [];
    const live = liveWindow(post, now);
    const pin = pinWindow(post, evs, live, now);
    const liveMs = live ? live.end - live.start : 0;
    const pinMs = pin && live ? overlapMs(pin.w, live) : 0;

    let opens = 0;
    let detailViews = 0;
    let sourceClicks = 0;
    let pinnedSourceClicks = 0;
    let normalSourceClicks = 0;
    let pickOpensWhilePinned = 0;
    const zones = new Map<string, number>();
    for (const ev of evs) {
      const t = Date.parse(ev.created_at);
      if (ev.event_name === "card_open") {
        opens++;
        const z = typeof ev.properties?.zone === "string" ? (ev.properties.zone as string) : "unknown";
        zones.set(z, (zones.get(z) ?? 0) + 1);
        if (z === "editor_pick" && ev.properties?.pinned === true) pickOpensWhilePinned++;
      } else if (ev.event_name === "card_click") {
        detailViews++;
      } else if (ev.event_name === "source_link_click") {
        sourceClicks++;
        if (!live || !inWindow(t, live)) continue; // 게시 기간 밖(마감 뒤 등)은 비교에서 뺀다
        if (inWindow(t, pin?.w ?? null)) pinnedSourceClicks++;
        else normalSourceClicks++;
      }
    }

    const topZones = [...zones.entries()]
      .map(([zone, n]) => ({ zone, opens: n }))
      .sort((a, b) => b.opens - a.opens || a.zone.localeCompare(b.zone))
      .slice(0, 2);

    rows.push({
      id: post.id,
      title: post.title,
      company: businessName(post),
      reason,
      mailDate: mailDate(post),
      status: post.status,
      createdAt: post.created_at,
      deadline: post.deadline,
      liveDays: liveMs / DAY_MS,
      pin: pin
        ? {
            from: new Date(pin.rawFrom).toISOString(),
            until: new Date(pin.rawUntil).toISOString(),
            source: pin.source,
            days: pinMs / DAY_MS,
            active: pin.rawFrom <= now && now < pin.rawUntil,
          }
        : null,
      opens,
      detailViews,
      sourceClicks,
      sourceRate: opens > 0 ? sourceClicks / opens : null,
      pinnedSourceClicks,
      normalSourceClicks,
      pinnedDays: pinMs / DAY_MS,
      normalDays: (liveMs - pinMs) / DAY_MS,
      pickOpensWhilePinned,
      topZones,
    });
  }

  rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const liveRows = rows.filter((r) => r.liveDays > 0);
  const pinnedDays = liveRows.reduce((s, r) => s + r.pinnedDays, 0);
  const normalDays = liveRows.reduce((s, r) => s + r.normalDays, 0);
  const pinnedClicks = liveRows.reduce((s, r) => s + r.pinnedSourceClicks, 0);
  const normalClicks = liveRows.reduce((s, r) => s + r.normalSourceClicks, 0);
  const pinnedWeeks = pinnedDays / 7;
  const normalWeeks = normalDays / 7;

  return {
    rows,
    summary: {
      cards: rows.length,
      liveCards: liveRows.length,
      pinnedCards: liveRows.filter((r) => r.pinnedDays > 0).length,
      pinnedWeeks,
      normalWeeks,
      pinnedClicks,
      normalClicks,
      pinnedPerWeek: pinnedDays > 0 ? pinnedClicks / pinnedWeeks : null,
      normalPerWeek: normalDays > 0 ? normalClicks / normalWeeks : null,
      enoughSample: liveRows.length >= MIN_CARDS && pinnedWeeks >= MIN_PIN_WEEKS,
      droppedNoise,
    },
  };
}

function fmt1(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString("ko-KR");
}

/** 화면 맨 위 한 줄 — 내부용. 업체에 보내는 문구가 아니다 */
export function summaryLine(s: PerfSummary): string {
  const pinned = s.pinnedPerWeek === null ? "아직 없음" : `${fmt1(s.pinnedPerWeek)}번`;
  const normal = s.normalPerWeek === null ? "아직 없음" : `${fmt1(s.normalPerWeek)}번`;
  const base = `추천 노출 중 1주 평균 원문 클릭 ${pinned} / 일반 노출 1주 평균 ${normal} (카드 ${s.liveCards}개, 추천 노출 ${fmt1(s.pinnedWeeks)}주)`;
  return s.enoughSample
    ? base
    : `${base} [표본 부족 — 카드 ${MIN_CARDS}개·고정 주 ${MIN_PIN_WEEKS}개 미만]`;
}
