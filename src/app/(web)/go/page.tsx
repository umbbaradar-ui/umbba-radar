// ============================================
// /go — 인스타 프로필 링크 1개짜리 '이번 주 링크' 허브 (C332)
//
// 인스타 프로필 링크를 /go?utm_source=ig&utm_medium=bio 로 두면, 그 주 릴스·카드뉴스에서 말한 주제의 가이드와
// 출산·육아 준비 체크 4편, 앱 시작 버튼을 한 화면에 모은다. 데이터·규칙은 src/modules/go/hub.ts 머리 주석.
// - 검색용 페이지가 아니다: noindex(follow 는 허용) · sitemap 에 넣지 않는다 · canonical 은 자기 주소(/go).
// - 공유 버튼 없음(공유 기능은 10/2 반려 범위). 제휴 링크 없음(전부 내부 링크).
// ============================================

import type { Metadata } from "next";
import Link from "next/link";
import { AD_BADGE_LABEL } from "@/modules/guide/disclosure";
import { GUIDE_UI_ENTRY_HIDDEN } from "@/modules/guide/constants";
import { GoTracker } from "@/modules/go/GoTracker";
import { buildGoHub } from "@/modules/go/hub";

export const metadata: Metadata = {
  title: "이번 주 링크 · 엄빠레이더",
  description: "엄빠레이더 인스타에서 이번 주 말한 가이드와 출산·육아 준비 체크를 한곳에 모았어요.",
  robots: { index: false, follow: true, googleBot: { index: false, follow: true } },
  // 루트 레이아웃의 canonical "/" 를 물려받지 않게 자기 주소로 덮는다(noindex 와 엇갈린 신호 방지).
  alternates: { canonical: "/go" },
};

// go.json 이 2주 넘게 안 바뀌면 '이번 주' 칸을 숨기는 판단이 요청 시각 기준이어야 한다(빌드 시각 고정 X).
export const dynamic = "force-dynamic";

export default function GoPage() {
  const hub = buildGoHub();
  return (
    <main className="mx-auto max-w-md px-4 pb-12 pt-5 break-keep" data-go-week={hub.week}>
      <GoTracker week={hub.week} />
      <header className="mb-5">
        <p className="text-xs font-semibold text-rose-500">엄빠레이더 인스타</p>
        <h1 className="mt-0.5 text-[22px] font-extrabold tracking-tight text-slate-900">이번 주 링크</h1>
      </header>

      {!GUIDE_UI_ENTRY_HIDDEN && hub.thisWeek.length > 0 && (
        <section aria-labelledby="go-week" className="mb-7" data-go-section="week">
          <h2 id="go-week" className="mb-2.5 text-[15px] font-bold text-slate-800">
            이번 주 릴스·카드뉴스에서 말한 것
          </h2>
          <ul className="space-y-2.5">
            {hub.thisWeek.map((s) => (
              <li key={s.slot}>
                <Link
                  href={s.href}
                  data-go-slot={s.slot}
                  data-go-slug={s.slug}
                  className="block rounded-2xl bg-white px-4 py-3.5 shadow-[0_2px_12px_rgba(15,23,42,0.06)] ring-1 ring-rose-100 active:bg-rose-50"
                >
                  {(s.when || s.said) && (
                    <span className="block text-[12px] leading-snug text-slate-500">
                      {s.when}
                      {s.when && s.said && " · "}
                      {s.said}
                    </span>
                  )}
                  <span className="mt-1 block text-[15px] font-bold leading-snug text-slate-900">
                    {s.title} <span aria-hidden className="text-rose-400">→</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!GUIDE_UI_ENTRY_HIDDEN && hub.cards.length > 0 && (
        <section aria-labelledby="go-cards" className="mb-8" data-go-section="cards">
          <h2 id="go-cards" className="mb-1 text-[15px] font-bold text-slate-800">
            출산·육아 준비 체크
          </h2>
          <p className="mb-2.5 text-[12.5px] text-slate-500">
            공식 안내 기준 목록이에요. 챙긴 건 가이드에서 체크해 두세요.
          </p>
          <ul className="grid grid-cols-2 gap-2.5">
            {hub.cards.map((c) => (
              <li key={c.slug}>
                <Link
                  href={c.href}
                  data-go-slot={c.slot}
                  data-go-slug={c.slug}
                  data-mode={c.sponsored ? "affiliate" : "checklist"}
                  className="flex h-full flex-col rounded-2xl bg-white px-3.5 py-3 shadow-[0_2px_12px_rgba(15,23,42,0.06)] ring-1 ring-slate-100 active:bg-slate-50"
                >
                  {c.sponsored && (
                    <span className="mb-1 self-start rounded-full bg-amber-800 px-[7px] py-0.5 text-[11px] font-extrabold text-white">
                      {AD_BADGE_LABEL}
                    </span>
                  )}
                  <span className="text-[14px] font-bold leading-snug text-slate-900">{c.title}</span>
                  <span className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-slate-500">
                    {c.guideTitle}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Link
        href={hub.appHref}
        data-go-slot="app"
        data-go-slug="home"
        className="block rounded-2xl bg-rose-500 py-3.5 text-center text-[16px] font-extrabold text-white shadow-sm active:bg-rose-600"
      >
        엄빠레이더 시작하기
      </Link>
      <p className="mt-2 text-center text-[12px] text-slate-500">
        육아 체험단·이벤트 마감을 매일 모아 보여 줘요
      </p>
    </main>
  );
}
