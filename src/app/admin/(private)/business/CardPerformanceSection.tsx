// ============================================
// /admin/business?tab=cards — 업체 카드 성과 (내부용, 업체에 보내지 않음)
// 집계: modules/business/card-performance(-core).ts — 기존 이벤트만 읽음
// ============================================

import Link from "next/link";
import { selectBusinessCardPerformance } from "@/modules/business/card-performance";
import {
  summaryLine,
  BUSINESS_REASON_LABELS,
  PIN_SOURCE_LABELS,
  MIN_CARDS,
  MIN_PIN_WEEKS,
  type CardPerf,
} from "@/modules/business/card-performance-core";
import { setRecommendPinAction } from "@/modules/business/actions";

/** CardSlot zone → 쉬운 이름 (stats/page.tsx ZONE_LABELS와 같은 뜻, 짧게) */
const ZONE_SHORT: Record<string, string> = {
  deadline_radar: "마감 레이더",
  keyword: "요즘 키워드",
  my_child_new: "우리 아이 신규",
  guest_teaser: "비로그인 티저",
  editor_pick: "추천 픽",
  deadline_unknown: "마감미정",
  living_shelf: "리빙 선반",
  explore_grid: "탐색",
  my_radar: "내 레이더",
  guide_benefits: "가이드",
  unknown: "모름",
};

const STATUS_LABEL: Record<CardPerf["status"], string> = {
  draft: "임시",
  pending: "승인 대기",
  published: "게시 중",
  expired: "마감",
};

function md(iso: string | null): string {
  if (!iso) return "-";
  return new Date(iso).toLocaleDateString("ko-KR", {
    timeZone: "Asia/Seoul",
    month: "numeric",
    day: "numeric",
  });
}

function pct(r: number | null): string {
  return r === null ? "-" : `${Math.round(r * 100)}%`;
}

function days1(n: number): string {
  return `${Math.round(n * 10) / 10}일`;
}

export async function CardPerformanceSection() {
  let data: Awaited<ReturnType<typeof selectBusinessCardPerformance>>;
  try {
    data = await selectBusinessCardPerformance();
  } catch (e) {
    return (
      <div className="rounded-2xl border border-dashed border-rose-300 bg-white p-6 text-sm text-rose-600">
        성과를 불러오지 못했어요. 잠시 뒤 다시 열어 주세요.
        <p className="mt-1 text-[11px] text-slate-400">{e instanceof Error ? e.message.slice(0, 160) : ""}</p>
      </div>
    );
  }
  const { rows, summary, hasPinFrom } = data;

  return (
    <section className="space-y-4">
      {/* 맨 위 한 줄 — 가격 정할 때 보는 숫자 */}
      <div
        className={`rounded-2xl p-4 shadow-sm ${summary.enoughSample ? "bg-emerald-50" : "bg-amber-50"}`}
        data-testid="perf-summary"
      >
        <p className="text-sm font-bold text-slate-900">{summaryLine(summary)}</p>
        <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
          원문 클릭 = 카드 안 &lsquo;신청하러 가기&rsquo;를 누른 수. 추천 노출 = 홈 &lsquo;추천 픽&rsquo; 맨 앞 고정(무료).
          카드 {MIN_CARDS}개·추천 노출 {MIN_PIN_WEEKS}주가 쌓이면 이 숫자를 가격 근거로 씁니다.
          {summary.droppedNoise > 0 && ` 우리 쪽 테스트·봇 기록 ${summary.droppedNoise}건은 뺐어요.`}
          {!hasPinFrom && " 추천 노출 시작일은 아직 기록 칸이 없어 추정이에요(끝나는 날 7일 전부터)."}
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
          <p className="text-sm text-slate-400">아직 업체 카드가 없어요.</p>
          <p className="mt-1 text-[11px] text-slate-400">
            본문 첫 줄이 <code>[업체 직접 안내 · 메일 MM/DD]</code>로 시작하거나, 스폰서드 체크한 카드가 여기 모여요.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
          <table className="w-full min-w-[860px] text-left text-xs">
            <thead className="bg-slate-50 text-[11px] text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">카드</th>
                <th className="px-2 py-2 font-medium">게시 · 마감</th>
                <th className="px-2 py-2 font-medium">추천 노출</th>
                <th className="px-2 py-2 text-right font-medium">목록에서 누름</th>
                <th className="px-2 py-2 text-right font-medium">원문 클릭</th>
                <th className="px-2 py-2 text-right font-medium">원문 클릭률</th>
                <th className="px-2 py-2 text-right font-medium">추천 중 / 평소</th>
                <th className="px-2 py-2 font-medium">많이 눌린 자리</th>
                <th className="px-2 py-2 font-medium">추천 노출 켜기</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className="align-top" data-testid="perf-row">
                  <td className="max-w-[220px] px-3 py-2">
                    <Link href={`/admin/${r.id}/edit`} className="font-bold text-slate-900 hover:underline">
                      {r.title}
                    </Link>
                    <p className="mt-0.5 text-[10px] text-slate-400">
                      {r.company}
                      {r.mailDate && ` · 메일 ${r.mailDate}`} · {STATUS_LABEL[r.status]}
                      <span title={BUSINESS_REASON_LABELS[r.reason]}> · 업체 카드 근거: {BUSINESS_REASON_LABELS[r.reason]}</span>
                    </p>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-slate-600">
                    {md(r.createdAt)} ~ {md(r.deadline)}
                    <p className="text-[10px] text-slate-400">보인 기간 {days1(r.liveDays)}</p>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-slate-600">
                    {r.pin ? (
                      <>
                        {r.pin.active && (
                          <span className="mr-1 rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                            지금 추천 중
                          </span>
                        )}
                        {md(r.pin.from)} ~ {md(r.pin.until)}
                        <p className="text-[10px] text-slate-400">
                          {PIN_SOURCE_LABELS[r.pin.source]} · 겹친 {days1(r.pinnedDays)}
                          {r.pin.days > 0 && r.pickOpensWhilePinned === 0 && " · 추천 픽에서 눌린 기록 없음"}
                        </p>
                      </>
                    ) : (
                      <span className="text-slate-300">없음</span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-right tabular-nums">{r.opens}</td>
                  <td className="px-2 py-2 text-right font-bold tabular-nums">{r.sourceClicks}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{pct(r.sourceRate)}</td>
                  <td className="whitespace-nowrap px-2 py-2 text-right tabular-nums text-slate-600">
                    {r.pinnedSourceClicks} / {r.normalSourceClicks}
                  </td>
                  <td className="px-2 py-2 text-slate-600">
                    {r.topZones.length === 0
                      ? "-"
                      : r.topZones.map((z) => `${ZONE_SHORT[z.zone] ?? z.zone} ${z.opens}`).join(" · ")}
                  </td>
                  <td className="px-2 py-2">
                    {r.status !== "published" ? (
                      <span className="text-[10px] text-slate-400">게시 중일 때만</span>
                    ) : (
                      <div className="flex gap-1">
                        {[7, 14].map((d) => (
                          <form key={d} action={setRecommendPinAction.bind(null, r.id, d)}>
                            <button
                              type="submit"
                              className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] text-slate-700 hover:bg-slate-200"
                            >
                              {d}일
                            </button>
                          </form>
                        ))}
                        {r.pin?.active && (
                          <form action={setRecommendPinAction.bind(null, r.id, 0)}>
                            <button
                              type="submit"
                              className="rounded-lg bg-rose-50 px-2 py-1 text-[11px] text-rose-600 hover:bg-rose-100"
                            >
                              끄기
                            </button>
                          </form>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ul className="space-y-0.5 text-[11px] leading-relaxed text-slate-500">
        <li>· 업체 카드 = 본문 첫 줄 &lsquo;[업체 직접 안내 …]&rsquo;, 스폰서드 체크, 또는 업체 문의에 적힌 링크와 원문 링크가 같은 카드.</li>
        <li>· 추천 노출은 한 번에 1~2건, 마감까지(최대 2주). 돈·물품을 받지 않으니 &lsquo;광고&rsquo; 표시는 없어요.</li>
        <li>· 추천 픽 자격(마감 명확·체험단/서포터즈 등)이 안 되는 카드는 켜도 추천 픽에 안 떠요 — &lsquo;추천 픽에서 눌린 기록 없음&rsquo;이면 확인.</li>
        <li>· 이 화면 숫자는 내부용이에요. 업체에 보내지 않아요.</li>
      </ul>
    </section>
  );
}
