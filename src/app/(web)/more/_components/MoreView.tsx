"use client";

// ============================================
// '전체' 화면 본체 — 시안-2 개선안 (2026-12-03)
// 기존 기능 재사용: 푸시 설정 모달(PushSettingsRow), 설치 안내(InstallQuickTile),
// 사용법 다시보기(clearTutorialSeen → 홈), 로그아웃(signOutAction).
// 내 현황: 로그인은 서버 statusMap, 비로그인은 이 기기(localStorage) — 내 레이더와 같은 기준.
// ============================================

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { signOutAction } from "@/modules/user/actions";
import { clearTutorialSeen } from "@/modules/onboarding/storage";
import { PushSettingsRow } from "@/modules/notification/ui/PushSettings";
import { InstallQuickTile } from "@/modules/user/ui/InstallActions";
import {
  listUserPostStatuses,
  subscribe,
  type UserPostStatusValue,
} from "@/modules/personalization/service";
import { Logo } from "@/shared/ui/Logo";
import { BearPoseImage, Icon3D, type Icon3DName } from "@/shared/ui/Icon3D";
import { STAGE_LABELS } from "@/shared/types/post";
import { calcMonthsOld, getStagesForChild } from "@/shared/utils/stages";
import { calcDDay } from "@/shared/utils/dday";

interface Props {
  loggedIn: boolean;
  userName: string | null;
  kids: { birth_date: string; nickname: string | null }[];
  activeLite: { id: string; deadline: string | null; deadline_unknown?: boolean | null }[];
  serverStatusMap: Record<string, UserPostStatusValue>;
}

/** 곧 마감 = 관심·신청한 카드 중 오늘~3일 안 마감 (홈 마감 레이더와 같은 D-3 기준) */
const SOON_DAYS = 3;

export function MoreView({
  loggedIn,
  userName,
  kids,
  activeLite,
  serverStatusMap,
}: Props) {
  const [statusMap, setStatusMap] = useState(serverStatusMap);
  const [hydrated, setHydrated] = useState(loggedIn);

  useEffect(() => {
    if (loggedIn) return;
    // 비로그인: 이 기기(localStorage) 기록 — 첫 프레임 뒤 읽고, 바뀌면 다시 읽는다
    const sync = () => {
      setStatusMap(listUserPostStatuses());
      setHydrated(true);
    };
    const raf = requestAnimationFrame(sync);
    const unsub = subscribe(sync);
    return () => {
      cancelAnimationFrame(raf);
      unsub();
    };
  }, [loggedIn]);

  const stats = useMemo(() => {
    let interested = 0;
    let applied = 0;
    let soon = 0;
    for (const p of activeLite) {
      const st = statusMap[p.id];
      if (!st) continue;
      if (st === "interested") interested++;
      if (st === "applied") applied++;
      const d = calcDDay(p.deadline);
      if (d && d.days >= 0 && d.days <= SOON_DAYS) soon++;
    }
    return { interested, applied, soon };
  }, [activeLite, statusMap]);

  const child = kids[0] ?? null;
  const childLine = useMemo(() => {
    if (!child) return null;
    const months = calcMonthsOld(child.birth_date);
    const age =
      months < 0 ? "출산 준비 중" : months < 24 ? `생후 ${months}개월` : `${Math.floor(months / 12)}살`;
    const stage = getStagesForChild(child.birth_date).filter((s) => s !== "all_ages");
    const name = child.nickname?.trim() || (userName ? `${userName}님` : "우리 아이");
    return {
      title: `${name} · ${age}`,
      desc:
        stage.length > 0
          ? `${STAGE_LABELS[stage[stage.length - 1]]} 맞춤으로 골라 드리고 있어요`
          : "우리 아이 맞춤으로 골라 드리고 있어요",
    };
  }, [child, userName]);

  return (
    <main className="mx-auto max-w-md px-4 pb-6 pt-3">
      <h1 className="mb-3 px-1 text-[22px] text-cocoa">메뉴</h1>

      {/* 1. 내 카드 */}
      <section className="flex items-center gap-3 rounded-[26px] bg-white p-4 shadow-soft">
        <Logo size={54} priority />
        <div className="min-w-0 flex-1">
          {loggedIn ? (
            <>
              <p className="font-round truncate text-[17px] text-cocoa">
                {childLine?.title ?? `${userName ?? "부모"}님`}
              </p>
              <p className="mt-0.5 truncate text-xs text-muted">
                {childLine?.desc ?? "아이 정보를 등록하면 내 것만 골라드려요"}
              </p>
            </>
          ) : (
            <>
              <p className="font-round text-[17px] text-cocoa">반가워요!</p>
              <p className="mt-0.5 text-xs text-muted">
                로그인하면 관심·신청 기록이 모든 기기에 저장돼요
              </p>
            </>
          )}
        </div>
        {loggedIn ? (
          <Link
            href={kids.length > 0 ? "/me" : "/signup/profile"}
            className="shrink-0 rounded-full bg-cocoa px-3.5 py-2.5 text-xs font-bold text-white active:scale-95"
          >
            아이 정보
          </Link>
        ) : (
          <Link
            href="/login?next=/more"
            className="shrink-0 rounded-full bg-cocoa px-3.5 py-2.5 text-xs font-bold text-white active:scale-95"
          >
            로그인하기
          </Link>
        )}
      </section>

      {/* 2. 내 현황 3칸 — 누르면 내 레이더 해당 탭 */}
      <section className="mt-2.5 flex divide-x divide-line rounded-[22px] bg-white shadow-soft">
        <StatCell href="/my?tab=interested" label="관심" n={hydrated ? stats.interested : null} />
        <StatCell href="/my?tab=applied" label="신청함" n={hydrated ? stats.applied : null} />
        <StatCell href="/my?tab=interested" label="곧 마감" n={hydrated ? stats.soon : null} hot />
      </section>

      {/* 3. 바로가기 8칸 */}
      <SubTitle>바로가기</SubTitle>
      <section className="grid grid-cols-4 gap-2">
        <QuickLink href="/explore?type=giveaway" icon="gift" label="증정 이벤트" />
        <QuickLink href="/explore?type=experience" icon="camera" label="체험단" />
        <QuickLink href="/explore?type=supporters" icon="megaphone" label="서포터즈" />
        <QuickLink href="/explore?type=kids_model" icon="balloon" label="키즈모델" />
        <QuickLink href="/notifications" icon="bell" label="알림함" />
        <QuickLink href="/archive" icon="calendar" label="지난 이벤트" />
        <InstallQuickTile className={QUICK_CLASS}>
          <Icon3D name="phone" size={32} />
          앱 설치
        </InstallQuickTile>
        {/* 사용법 다시보기 — 본 기록 지우고 홈에서 튜토리얼 재노출 (기존 시트와 같은 동작) */}
        <button
          type="button"
          onClick={() => {
            clearTutorialSeen();
            window.location.href = "/";
          }}
          className={QUICK_CLASS}
        >
          <Icon3D name="sparkles" size={32} />
          사용법
        </button>
      </section>

      {/* 4. 이벤트 제보 */}
      <SubTitle>이벤트 제보</SubTitle>
      <Link
        href="/submit"
        className="relative block min-h-[96px] overflow-hidden rounded-[22px] bg-gradient-to-br from-cream to-[#FFE9E4] py-3.5 pl-4 pr-[104px] active:scale-[0.99]"
      >
        <p className="text-xs font-extrabold text-[#9A6420]">못 본 이벤트가 있나요?</p>
        <p className="font-round mt-1 text-[15px] leading-snug text-cocoa">
          알려 주시면 엄빠곰이
          <br />
          확인해서 올릴게요
        </p>
        <BearPoseImage pose="receipt" height={108} className="absolute -bottom-2.5 right-2" />
      </Link>

      {/* 5. 설정 */}
      <SubTitle>설정</SubTitle>
      <section className="divide-y divide-line overflow-hidden rounded-[22px] bg-white shadow-soft">
        <PushSettingsRow />
        <Link
          href={loggedIn ? "/me" : "/login?next=/me"}
          className="flex items-center gap-2.5 px-4 py-3.5 text-sm font-semibold text-cocoa active:bg-paper"
        >
          <Icon3D name="baby" size={22} />
          <span className="flex-1">아이 정보 수정</span>
          <span aria-hidden="true" className="text-xs text-muted">
            ›
          </span>
        </Link>
      </section>

      {/* 6. 맨 아래 작은 글씨 줄 */}
      <nav className="mt-5 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 px-2 text-xs text-muted">
        <Link href="/business" className="py-1 underline-offset-2 active:underline">
          업체·브랜드 문의
        </Link>
        <Dot />
        <Link href="/about/partners" className="py-1 underline-offset-2 active:underline">
          광고·제휴 안내
        </Link>
        <Dot />
        <Link href="/terms" className="py-1 underline-offset-2 active:underline">
          이용약관
        </Link>
        <Dot />
        <Link href="/privacy" className="py-1 underline-offset-2 active:underline">
          개인정보처리방침
        </Link>
        <Dot />
        {loggedIn ? (
          <form action={signOutAction} className="inline">
            <button type="submit" className="py-1 text-xs text-muted active:underline">
              로그아웃
            </button>
          </form>
        ) : (
          <Link href="/login?next=/more" className="py-1 active:underline">
            로그인
          </Link>
        )}
      </nav>
    </main>
  );
}

const QUICK_CLASS =
  "flex flex-col items-center justify-center gap-1 whitespace-nowrap rounded-[18px] bg-white px-0.5 pb-2.5 pt-3 text-center text-xs font-bold tracking-tight text-cocoa shadow-soft transition active:scale-95";

function QuickLink({ href, icon, label }: { href: string; icon: Icon3DName; label: string }) {
  return (
    <Link href={href} className={QUICK_CLASS}>
      <Icon3D name={icon} size={32} />
      {label}
    </Link>
  );
}

function StatCell({
  href,
  label,
  n,
  hot,
}: {
  href: string;
  label: string;
  n: number | null;
  hot?: boolean;
}) {
  return (
    <Link
      href={href}
      className="flex-1 py-3 text-center text-xs font-semibold text-muted transition active:bg-paper"
    >
      <b className={`font-round block text-xl ${hot && n ? "text-accent-deep" : "text-cocoa"}`}>
        {n ?? "–"}
      </b>
      {label}
    </Link>
  );
}

function SubTitle({ children }: { children: React.ReactNode }) {
  return <p className="px-1 pb-2 pt-4 text-xs font-extrabold text-muted">{children}</p>;
}

function Dot() {
  return <span aria-hidden="true">·</span>;
}
