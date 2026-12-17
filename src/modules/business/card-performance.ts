// ============================================
// 업체 카드 성과 — DB 읽기 (서버 전용). 집계는 card-performance-core.ts
//
// egress 줄이기: 카드 전량(본문 포함)을 내려받지 않는다.
//   posts   = 스폰서드 OR 본문에 '업체 직접 안내' OR 업체 문의 링크와 같은 원문 링크 → 보통 수십 건
//   events  = 그 카드들의 card_open·card_click·source_link_click 만 (새 이벤트 없음)
// 1,000행 상한은 fetchAllRows 페이지 루프.
// ============================================

import "server-only";
import { supabaseServer } from "@/shared/db/supabase-server";
import { fetchAllRows } from "@/shared/db/fetch-all-rows";
import {
  computeCardPerformance,
  normalizeUrl,
  type PerfEvent,
  type PerfPost,
  type CardPerf,
  type PerfSummary,
} from "./card-performance-core";

const BASE_COLS =
  "id, title, brand_name, body, source_url, status, deadline, created_at, is_sponsored, pinned_until";
/** 027 적용 뒤에만 있는 컬럼 — 없으면 BASE_COLS로 다시 읽는다(화면 안 깨짐) */
const PIN_FROM_COL = "pinned_from";
const PERF_EVENTS = ["card_open", "card_click", "source_link_click"] as const;
const ID_CHUNK = 80;

function missingPinFrom(msg: string): boolean {
  return msg.includes(PIN_FROM_COL);
}

async function selectBusinessCandidates(links: string[]): Promise<{ posts: PerfPost[]; hasPinFrom: boolean }> {
  const run = async (cols: string) => {
    const out: PerfPost[] = [];
    const a = await fetchAllRows<PerfPost>("cardPerf.posts", (from, to) =>
      supabaseServer
        .from("posts")
        .select(cols)
        // PostgREST or() 안 와일드카드는 * — 본문 어디든 있으면 가져오고, '첫 줄' 판정은 core에서
        .or("is_sponsored.is.true,body.ilike.*업체*직접*안내*")
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: PerfPost[] | null; error: { message: string } | null }>
    );
    out.push(...a);
    for (let i = 0; i < links.length; i += ID_CHUNK) {
      const chunk = links.slice(i, i + ID_CHUNK);
      const { data, error } = await supabaseServer.from("posts").select(cols).in("source_url", chunk);
      if (error) throw new Error(`cardPerf.postsByLink: ${error.message}`);
      out.push(...((data ?? []) as unknown as PerfPost[]));
    }
    const seen = new Set<string>();
    return out.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
  };
  try {
    return { posts: await run(`${BASE_COLS}, ${PIN_FROM_COL}`), hasPinFrom: true };
  } catch (e) {
    if (!(e instanceof Error) || !missingPinFrom(e.message)) throw e;
    return { posts: await run(BASE_COLS), hasPinFrom: false };
  }
}

async function selectInquiryLinks(): Promise<string[]> {
  const { data, error } = await supabaseServer
    .from("business_inquiries")
    .select("link_url")
    .not("link_url", "is", null);
  if (error) return []; // 문의 테이블 문제로 성과판까지 죽지 않게
  return [...new Set(((data ?? []) as Array<{ link_url: string | null }>).map((r) => r.link_url?.trim() ?? "").filter(Boolean))];
}

async function selectEventsFor(postIds: string[], since: string): Promise<PerfEvent[]> {
  const out: PerfEvent[] = [];
  for (let i = 0; i < postIds.length; i += ID_CHUNK) {
    const chunk = postIds.slice(i, i + ID_CHUNK);
    const rows = await fetchAllRows<PerfEvent>("cardPerf.events", (from, to) =>
      supabaseServer
        .from("events")
        .select("event_name, post_id, created_at, properties")
        .in("event_name", [...PERF_EVENTS])
        .in("post_id", chunk)
        .gte("created_at", since)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to)
    );
    out.push(...rows);
  }
  return out;
}

export interface BusinessCardPerformance {
  rows: CardPerf[];
  summary: PerfSummary;
  /** 027(pinned_from) 적용 여부 — false면 추천 노출 시작일은 추정 */
  hasPinFrom: boolean;
}

export async function selectBusinessCardPerformance(now: number = Date.now()): Promise<BusinessCardPerformance> {
  const rawLinks = await selectInquiryLinks();
  const { posts, hasPinFrom } = await selectBusinessCandidates(rawLinks);
  const inquiryLinks = new Set(rawLinks.map(normalizeUrl).filter(Boolean));

  // core가 업체 카드만 남긴다 — 이벤트는 그 카드들 것만 읽는다
  const pre = computeCardPerformance(posts, [], { now, inquiryLinks });
  const ids = pre.rows.map((r) => r.id);
  if (ids.length === 0) return { ...pre, hasPinFrom };

  const since = pre.rows.reduce((min, r) => (r.createdAt < min ? r.createdAt : min), pre.rows[0].createdAt);
  const events = await selectEventsFor(ids, since);
  const result = computeCardPerformance(
    posts.filter((p) => ids.includes(p.id)),
    events,
    { now, inquiryLinks }
  );
  return { ...result, hasPinFrom };
}

/** 추천 노출(무료 상단 고정) 켜기/끄기. 끄기는 pinned_until=지금 으로 남겨 기간 기록을 지우지 않는다 */
export async function setRecommendPin(id: string, days: number | null): Promise<void> {
  const now = new Date();
  const patch: Record<string, string | null> =
    days === null
      ? { pinned_until: now.toISOString() }
      : {
          pinned_until: new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString(),
          [PIN_FROM_COL]: now.toISOString(),
        };
  let { error } = await supabaseServer.from("posts").update(patch).eq("id", id);
  if (error && missingPinFrom(error.message)) {
    // 027 미적용 — 시작일 없이 끝나는 날만 저장(시작은 화면에서 추정)
    const rest = { ...patch };
    delete rest[PIN_FROM_COL];
    ({ error } = await supabaseServer.from("posts").update(rest).eq("id", id));
  }
  if (error) throw new Error(`setRecommendPin: ${error.message}`);
}
