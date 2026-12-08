// ============================================
// GET /api/cron/push-digest?slot=morning|evening
//   Vercel cron: 03:00 UTC(12:00 KST) morning · 11:00 UTC(20:00 KST) evening
//   docs/PUSH-POLICY.md v1. 결과는 events(ops_push_digest)에 1행, 실패면 텔레그램.
//
// 점검(관리자): Authorization: Bearer CRON_SECRET 로
//   ?slot=morning&dry=1          — 발송 없이 누가 무엇을 받을지 미리보기
//   ?check=1                     — 발송 키(VAPID) 설정 여부·구독자 수
// ============================================

import { NextResponse } from "next/server";
import { supabaseServer } from "@/shared/db/supabase-server";
import { runDigest, type DigestSlot } from "@/modules/notification/digest";
import { getAllSubscriptions, isPushConfigured } from "@/modules/notification/push-service";
import { sendTelegram } from "@/modules/ingestion/health-watchdog";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const expected = `Bearer ${process.env.CRON_SECRET}`;
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== expected) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(request.url);

  if (url.searchParams.get("check") === "1") {
    let subscribers: number | string = 0;
    let users = 0;
    try {
      const subs = await getAllSubscriptions();
      subscribers = subs.length;
      users = new Set(subs.map((s) => s.user_id)).size;
    } catch (e) {
      subscribers = e instanceof Error ? e.message : String(e);
    }
    const { error: logErr } = await supabaseServer.from("push_send_log").select("id").limit(1);
    const { error: rpcErr } = await supabaseServer.rpc("push_last_visits", { uids: [] });
    return NextResponse.json({
      ok: true,
      vapid: isPushConfigured(),
      subscribers,
      users,
      migration025: !logErr && !rpcErr,
      migrationError: logErr?.message ?? rpcErr?.message ?? null,
    });
  }

  const slot = url.searchParams.get("slot") as DigestSlot | null;
  if (slot !== "morning" && slot !== "evening") {
    return NextResponse.json({ ok: false, error: "slot must be morning|evening" }, { status: 400 });
  }
  const dryRun = url.searchParams.get("dry") === "1";

  let result;
  try {
    result = await runDigest(slot, { dryRun });
  } catch (e) {
    result = {
      ok: false,
      slot,
      dryRun,
      error: e instanceof Error ? e.message : String(e),
    };
  }

  if (!dryRun) {
    await supabaseServer
      .from("events")
      .insert({ event_name: "ops_push_digest", properties: result })
      .then(({ error }) => error && console.error("[push-digest] log failed:", error.message));
    if (!result.ok && result.error !== "quiet_hours") {
      await sendTelegram(
        `🔔 엄빠레이더 푸시 ${slot === "morning" ? "아침" : "저녁"} 발송 실패\n원인: ${result.error}\n할 일: ${
          result.error === "vapid_missing"
            ? "Vercel 환경변수 NEXT_PUBLIC_VAPID_PUBLIC_KEY·VAPID_PRIVATE_KEY 확인"
            : result.error?.includes("push_send_log") || result.error?.includes("push_last_visits")
              ? "Supabase SQL Editor에서 025_push_delivery.sql 실행"
              : "Vercel 로그 확인"
        }`
      ).catch(() => false);
    }
  }
  console.log("[push-digest]", JSON.stringify(result));
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
