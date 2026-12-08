// ============================================
// 푸시 다이제스트 — docs/PUSH-POLICY.md v1 구현 (2026-12-08)
//
//   낮 12:00 KST  morning(12/8 은재: 10시는 육아 중 바쁜 시간) : 내 아이 맞춤 신규 N건 / (자녀 미등록) 새 혜택 N건(≥3)
//   저녁 20:00 KST  evening : 관심 카드 중 내일(KST) 마감 N건
//
// 가드레일: 시각당 1건(사용자 단위 push_send_log UNIQUE), 0건 발송 금지,
// 조용한 시간(21:00~08:00 KST) 발송 금지, 오늘 이미 방문한 사람은 아침 생략,
// 14일+ 미방문은 아침 알림 주 1회, 3일+ 미방문은 문구 강조.
// 열림 측정(0014): url 끝 `pk=<mc|mn|e1|em>-<건수>` → 도착 화면이 push_open 1행 후 꼬리 삭제(analytics/pushOpen.ts)
// ============================================

import "server-only";
import { supabaseServer } from "@/shared/db/supabase-server";
import { getStagesForChildren } from "@/shared/utils/stages";
import { kstTodayStartIso } from "@/shared/utils/dday";
import type { StageCategory } from "@/shared/types/post";
import {
  getAllSubscriptions,
  isPushConfigured,
  sendToMany,
  type PushPayload,
  type SubscriptionWithPrefs,
} from "./push-service";
import { withPushTail, type PushKind } from "@/modules/analytics/pushOpen";

export type DigestSlot = "morning" | "evening";

const DAY_MS = 24 * 60 * 60 * 1000;
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

export function kstHourNow(): number {
  return new Date(Date.now() + KST_OFFSET_MS).getUTCHours();
}
export function kstDateKey(d = new Date()): string {
  return new Date(d.getTime() + KST_OFFSET_MS).toISOString().slice(0, 10);
}
/** 조용한 시간 21:00~08:00 KST */
export function isQuietHour(hour = kstHourNow()): boolean {
  return hour >= 21 || hour < 8;
}

export interface DigestResult {
  ok: boolean;
  slot: DigestSlot;
  dryRun: boolean;
  error?: string;
  users: number; // 구독자(고유)
  eligible: number; // 보낼 거리가 있는 사람
  skipped: Record<string, number>;
  sentUsers: number;
  sentDevices: number;
  failedDevices: number;
  goneDevices: number;
  preview?: Array<{ user: string; title: string; body: string; count: number }>;
  /** 열림 측정(0014) — 종류별 보낸 사람·기기 수(실제 발송 성공 기준). push_weekly.sql 분모 */
  by_kind?: Partial<Record<PushKind, { users: number; devices: number }>>;
}

interface Plan {
  userId: string;
  subs: SubscriptionWithPrefs[];
  payload: PushPayload;
  count: number;
  pk: PushKind;
}

function groupByUser(subs: SubscriptionWithPrefs[]): Map<string, SubscriptionWithPrefs[]> {
  const m = new Map<string, SubscriptionWithPrefs[]>();
  for (const s of subs) {
    const arr = m.get(s.user_id) ?? [];
    arr.push(s);
    m.set(s.user_id, arr);
  }
  return m;
}

/** 사용자 기기 중 하나라도 해당 종류를 켰으면 그 기기들만 */
function devicesWanting(subs: SubscriptionWithPrefs[], cats: string[]): SubscriptionWithPrefs[] {
  return subs.filter((s) => s.categories.some((c) => cats.includes(c)));
}

async function lastVisits(userIds: string[]): Promise<Map<string, number> | null> {
  if (userIds.length === 0) return new Map();
  const { data, error } = await supabaseServer.rpc("push_last_visits", { uids: userIds });
  if (error) {
    console.warn("[push-digest] push_last_visits unavailable:", error.message);
    return null; // 025 전 — 방문 기반 규칙은 건너뛴다
  }
  const m = new Map<string, number>();
  for (const r of (data ?? []) as Array<{ user_id: string; last_at: string }>) {
    m.set(r.user_id, new Date(r.last_at).getTime());
  }
  return m;
}

async function lastMorningSends(userIds: string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  if (userIds.length === 0) return m;
  const { data } = await supabaseServer
    .from("push_send_log")
    .select("user_id, created_at")
    .eq("kind", "morning")
    .gt("sent", 0)
    .in("user_id", userIds)
    .gte("created_at", new Date(Date.now() - 8 * DAY_MS).toISOString());
  for (const r of (data ?? []) as Array<{ user_id: string; created_at: string }>) {
    const t = new Date(r.created_at).getTime();
    if (t > (m.get(r.user_id) ?? 0)) m.set(r.user_id, t);
  }
  return m;
}

// ---------------- 아침 ----------------
async function planMorning(
  byUser: Map<string, SubscriptionWithPrefs[]>,
  skipped: Record<string, number>
): Promise<Plan[]> {
  const userIds = [...byUser.keys()];
  const now = Date.now();

  // 최근 24시간 새로 올라온 카드(마감 지난 것 제외) — 시기만 가져와 메모리에서 매칭
  const { data: postsData, error: postsErr } = await supabaseServer
    .from("posts")
    .select("id, stage_categories, created_at")
    .eq("status", "published")
    .gte("created_at", new Date(now - DAY_MS).toISOString())
    .or(`deadline.gte.${kstTodayStartIso()},deadline.is.null`)
    .limit(1000);
  if (postsErr) throw new Error(`posts: ${postsErr.message}`);
  const posts = (postsData ?? []) as Array<{ id: string; stage_categories: StageCategory[] | null }>;

  const { data: kids } = await supabaseServer
    .from("children")
    .select("user_id, birth_date")
    .in("user_id", userIds);
  const birthsByUser = new Map<string, { birth_date: string }[]>();
  for (const k of (kids ?? []) as Array<{ user_id: string; birth_date: string }>) {
    const arr = birthsByUser.get(k.user_id) ?? [];
    arr.push({ birth_date: k.birth_date });
    birthsByUser.set(k.user_id, arr);
  }

  const visits = await lastVisits(userIds);
  const lastSends = await lastMorningSends(userIds);
  const todayStart = new Date(kstTodayStartIso()).getTime();

  const plans: Plan[] = [];
  for (const [userId, subs] of byUser) {
    const lastVisit = visits?.get(userId);
    if (visits && lastVisit && lastVisit >= todayStart) {
      skipped.visited_today = (skipped.visited_today ?? 0) + 1;
      continue;
    }
    // 방문 기록이 30일 안에 없으면 '오래 안 옴'(주 1회 대상)으로 보되, 문구엔 날짜를 쓰지 않는다
    const awayDays =
      visits && lastVisit ? Math.floor((now - lastVisit) / DAY_MS) : visits ? 30 : 0;
    const awayLabel =
      visits && lastVisit && awayDays >= 3 && awayDays < 30 ? `${awayDays}일 동안 ` : awayDays >= 3 ? "그동안 " : "";
    if (awayDays >= 14) {
      const last = lastSends.get(userId) ?? 0;
      if (now - last < 7 * DAY_MS - 60 * 60 * 1000) {
        skipped.weekly_limit = (skipped.weekly_limit ?? 0) + 1;
        continue;
      }
    }

    const stages = getStagesForChildren(birthsByUser.get(userId) ?? []);
    const myChildDevices = devicesWanting(subs, ["my_child"]);
    const newDevices = devicesWanting(subs, ["new"]);

    let payload: PushPayload | null = null;
    let pk: PushKind = "mc";
    let count = 0;
    let devices: SubscriptionWithPrefs[] = [];

    if (stages.length > 0 && myChildDevices.length > 0) {
      count = posts.filter((p) =>
        (p.stage_categories ?? []).some((s) => s !== "all_ages" && stages.includes(s))
      ).length;
      if (count >= 1) {
        devices = myChildDevices;
        payload = {
          title: awayLabel
            ? `${awayLabel}못 본 맞춤 혜택이 있어요`
            : "내 아이 맞춤 혜택이 새로 떴어요",
          body: `우리 아이 시기에 맞는 새 혜택 ${count}건 — 놓치기 전에 확인해 보세요`,
          url: withPushTail("/notifications", "mc", count),
          tag: "morning-digest",
        };
      }
    }
    if (!payload && newDevices.length > 0) {
      pk = "mn";
      count = posts.length;
      if (count >= 3) {
        devices = newDevices;
        payload = {
          title: awayLabel ? `${awayLabel}새 혜택 ${count}건이 쌓였어요` : `새 혜택 ${count}건이 올라왔어요`,
          body: "임신·출산·육아 협찬·체험단을 모아 뒀어요",
          url: withPushTail("/", "mn", count),
          tag: "morning-digest",
        };
      }
    }
    if (!payload) {
      skipped.nothing_new = (skipped.nothing_new ?? 0) + 1;
      continue;
    }
    plans.push({ userId, subs: devices, payload, count, pk });
  }
  return plans;
}

// ---------------- 저녁 ----------------
function kstTomorrowRange(): { fromIso: string; toIso: string } {
  const from = new Date(kstTodayStartIso()).getTime() + DAY_MS;
  return { fromIso: new Date(from).toISOString(), toIso: new Date(from + DAY_MS).toISOString() };
}

async function planEvening(
  byUser: Map<string, SubscriptionWithPrefs[]>,
  skipped: Record<string, number>
): Promise<Plan[]> {
  const userIds = [...byUser.keys()];
  const { fromIso, toIso } = kstTomorrowRange();
  const { data: postsData, error: postsErr } = await supabaseServer
    .from("posts")
    .select("id, title, brand_name")
    .eq("status", "published")
    .eq("deadline_unknown", false)
    .gte("deadline", fromIso)
    .lt("deadline", toIso);
  if (postsErr) throw new Error(`posts: ${postsErr.message}`);
  const posts = (postsData ?? []) as Array<{ id: string; title: string; brand_name: string | null }>;
  if (posts.length === 0) {
    skipped.nothing_due = userIds.length;
    return [];
  }
  const postMap = new Map(posts.map((p) => [p.id, p]));

  const { data: st } = await supabaseServer
    .from("user_post_status")
    .select("user_id, post_id")
    .in("user_id", userIds)
    .in("post_id", posts.map((p) => p.id))
    .eq("status", "interested");
  const dueByUser = new Map<string, string[]>();
  for (const r of (st ?? []) as Array<{ user_id: string; post_id: string }>) {
    const arr = dueByUser.get(r.user_id) ?? [];
    arr.push(r.post_id);
    dueByUser.set(r.user_id, arr);
  }

  const plans: Plan[] = [];
  for (const [userId, subs] of byUser) {
    const due = dueByUser.get(userId) ?? [];
    const devices = devicesWanting(subs, ["deadline"]);
    if (due.length === 0 || devices.length === 0) {
      skipped.nothing_due = (skipped.nothing_due ?? 0) + 1;
      continue;
    }
    const first = postMap.get(due[0])!;
    const payload: PushPayload =
      due.length === 1
        ? {
            title: `내일 마감! ${first.brand_name ?? "관심 카드"}`,
            body: first.title,
            url: withPushTail(`/post/${first.id}`, "e1", 1),
            tag: "evening-deadline",
          }
        : {
            title: `관심 카드 ${due.length}건이 내일 마감돼요`,
            body: `${first.brand_name ?? first.title} 외 ${due.length - 1}건 — 오늘 신청해 두세요`,
            url: withPushTail("/my", "em", due.length),
            tag: "evening-deadline",
          };
    plans.push({ userId, subs: devices, payload, count: due.length, pk: due.length === 1 ? "e1" : "em" });
  }
  return plans;
}

// ---------------- 실행 ----------------
export async function runDigest(
  slot: DigestSlot,
  opts: { dryRun?: boolean; force?: boolean } = {}
): Promise<DigestResult> {
  const dryRun = Boolean(opts.dryRun);
  const result: DigestResult = {
    ok: true,
    slot,
    dryRun,
    users: 0,
    eligible: 0,
    skipped: {},
    sentUsers: 0,
    sentDevices: 0,
    failedDevices: 0,
    goneDevices: 0,
  };

  if (!dryRun && !opts.force && isQuietHour()) {
    return { ...result, ok: false, error: "quiet_hours" };
  }
  if (!dryRun && !isPushConfigured()) {
    return { ...result, ok: false, error: "vapid_missing" };
  }

  const all = await getAllSubscriptions();
  const byUser = groupByUser(all);
  result.users = byUser.size;
  if (byUser.size === 0) return result;

  const plans =
    slot === "morning"
      ? await planMorning(byUser, result.skipped)
      : await planEvening(byUser, result.skipped);
  result.eligible = plans.length;

  if (dryRun) {
    result.preview = plans.slice(0, 20).map((p) => ({
      user: p.userId.slice(0, 8),
      title: p.payload.title,
      body: p.payload.body,
      count: p.count,
    }));
    return result;
  }

  const refKey = kstDateKey();
  // 025 전이면 push_send_log 가 없다 → events(push_sent)로 같은 날 중복만 막는다(cron은 하루 1번)
  const probe = await supabaseServer.from("push_send_log").select("id").limit(1);
  const useLog = !probe.error;
  let sentToday = new Set<string>();
  if (!useLog) {
    const { data } = await supabaseServer
      .from("events")
      .select("user_id, properties")
      .eq("event_name", "push_sent")
      .gte("created_at", kstTodayStartIso());
    sentToday = new Set(
      ((data ?? []) as Array<{ user_id: string; properties: { kind?: string } }>)
        .filter((r) => r.properties?.kind === slot)
        .map((r) => r.user_id)
    );
  }

  for (const plan of plans) {
    let logId: number | null = null;
    if (useLog) {
      // 같은 날 같은 종류 1번 — 먼저 자리를 잡고(UNIQUE) 성공한 경우에만 보낸다
      const { data: claimed, error: claimErr } = await supabaseServer
        .from("push_send_log")
        .upsert(
          {
            user_id: plan.userId,
            kind: slot,
            ref_key: refKey,
            title: plan.payload.title,
            body: plan.payload.body,
            item_count: plan.count,
          },
          { onConflict: "user_id,kind,ref_key", ignoreDuplicates: true }
        )
        .select("id");
      if (claimErr) {
        return { ...result, ok: false, error: `push_send_log: ${claimErr.message}` };
      }
      if (!claimed || claimed.length === 0) {
        result.skipped.already_sent = (result.skipped.already_sent ?? 0) + 1;
        continue;
      }
      logId = (claimed[0] as { id: number }).id;
    } else if (sentToday.has(plan.userId)) {
      result.skipped.already_sent = (result.skipped.already_sent ?? 0) + 1;
      continue;
    }

    const stats = await sendToMany(plan.subs, plan.payload);
    result.sentDevices += stats.sent;
    result.failedDevices += stats.failed;
    result.goneDevices += stats.gone;
    if (stats.sent > 0) {
      result.sentUsers++;
      const k = (result.by_kind ??= {})[plan.pk] ?? { users: 0, devices: 0 };
      k.users++;
      k.devices += stats.sent;
      result.by_kind[plan.pk] = k;
    }
    if (logId !== null) {
      await supabaseServer
        .from("push_send_log")
        .update({ sent: stats.sent, failed: stats.failed, gone: stats.gone })
        .eq("id", logId);
    } else {
      await supabaseServer.from("events").insert({
        event_name: "push_sent",
        user_id: plan.userId,
        properties: { kind: slot, ref_key: refKey, count: plan.count, pk: plan.pk, ...stats },
      });
    }
  }
  return result;
}
