// ============================================
// GET /api/cron/notify-deadline
// 매일 09:00 KST(=00:00 UTC) Vercel cron 호출. (2026-12-08~ 푸시 발송은 push-digest로 이전)
//
// 로직:
//   1. 오늘 자정~내일 자정 KST 사이 마감되는 published 카드 찾기 (마감 D-1)
//   2. 그 카드에 status='interested' 표시한 user 목록 조회
//   3. 각 user의 push_subscriptions에 Web Push 발송
//
// 정책:
//   - 신규 매칭 카드는 푸시 X (인앱 알림만) — 자칫 자주 보내면 권한 박탈
//   - 관심 카드 마감만 푸시 (사용자가 직접 찜한 카드라 스팸 인식 거의 0)
//   - 카드별 tag → 같은 카드 알림 재발송 시 기존 알림 대체 (중복 방지)
// ============================================

import { NextResponse } from "next/server";
import { runHealthWatchdog } from "@/modules/ingestion/health-watchdog";
import { autoPublishReviewedPosts } from "@/modules/curation/repository";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  // 인증
  const authHeader = request.headers.get("authorization");
  const expected = `Bearer ${process.env.CRON_SECRET}`;
  if (!process.env.CRON_SECRET || authHeader !== expected) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized" },
      { status: 401 }
    );
  }

  // 워치독 수동 테스트: ?watchdog=test → 현재 상태를 강제로 텔레그램 발송 후 반환
  if (new URL(request.url).searchParams.get("watchdog") === "test") {
    // 테스트는 자동 발행을 실행하지 않고 미리보기(후보 수)만 포함
    const preview = await autoPublishReviewedPosts(false).catch(() => undefined);
    const w = await runHealthWatchdog({ force: true, autoPublish: preview }).catch(
      (e) => ({ error: e instanceof Error ? e.message : String(e) })
    );
    return NextResponse.json({ ok: true, watchdog: w, autoPublishPreview: preview });
  }

  // 점수 기반 자동 발행 — 2차 AI 검수 pass & 고점수(기본 85+) pending 카드 (2026-08-29).
  // 워치독 보고보다 먼저 실행해 아침 텔레그램에 발행 결과가 포함되게 한다.
  const autoPub = await autoPublishReviewedPosts().catch((e) => {
    console.error("[cron/notify-deadline] auto-publish failed:", e);
    return undefined;
  });

  // 새벽 파이프라인 워치독 — 매 cron(09:00 KST) 실행. 외부 호출 0, best-effort.
  // posts 기준 수집(24h)·미분류 backlog·검수·자동발행 요약을 텔레그램으로 보고.
  await runHealthWatchdog({ autoPublish: autoPub }).catch((e) =>
    console.error("[cron/notify-deadline] watchdog failed:", e)
  );

  // 관심 카드 마감 푸시는 2026-12-08부터 저녁 20:00 다이제스트(/api/cron/push-digest?slot=evening)가
  // 맡는다(PUSH-POLICY v1). 여기서도 보내면 같은 카드 알림이 하루 2번 가므로 이 route는
  // 자동 발행·워치독만 돈다.
  return NextResponse.json({ ok: true, push: "moved_to_push_digest" });
}
