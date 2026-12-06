"use client";

// ============================================
// 모바일 하단 탭 네비게이션 — 4탭 (2026-12-03 디자인 개편)
//   홈 / 탐색 / 내 레이더 / 전체
// 데스크탑(md+)에서는 숨김. 모바일 PWA 풀스크린에서 "앱처럼" 느껴지게 함.
//
// 예전 '더보기' 슬라이드업 시트의 항목(알림·푸시 설정·사용법·앱 설치·지난 이벤트·
// 업체 문의·광고 안내·약관·개인정보·로그인/로그아웃)은 전부 '전체' 화면(/more)으로 옮겼다.
// 아이콘은 3D 아이콘(house/search/heart/compass). 선택 탭은 강조색 글씨 + 컬러 아이콘,
// 나머지는 흐린 회색 아이콘.
// ============================================

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon3D, type Icon3DName } from "@/shared/ui/Icon3D";
import { track } from "@/modules/analytics/service";
import { NAV_CLICK_EVENT, navTabProps, type NavTab } from "@/modules/analytics/navClick";

export function BottomTabNav() {
  const pathname = usePathname();

  const isHome = pathname === "/";
  const isExplore = pathname.startsWith("/explore");
  const isMy = pathname.startsWith("/my");
  const isMore = pathname.startsWith("/more");

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white/95 backdrop-blur md:hidden">
      <div className="pb-safe mx-auto flex max-w-md px-1.5">
        <Tab href="/" to="home" pathname={pathname} label="홈" icon="house" active={isHome} />
        <Tab href="/explore" to="explore" pathname={pathname} label="탐색" icon="search" active={isExplore} />
        <Tab
          href="/my"
          to="my"
          pathname={pathname}
          label="내 레이더"
          icon="heart"
          active={isMy}
          dataTutorial="tab-my"
        />
        <Tab href="/more" to="more" pathname={pathname} label="메뉴" icon="compass" active={isMore} />
      </div>
    </nav>
  );
}

function Tab({
  href,
  to,
  pathname,
  label,
  icon,
  active,
  dataTutorial,
}: {
  href: string;
  /** nav_click 의 to (C576 0013) */
  to: NavTab;
  pathname: string | null;
  label: string;
  icon: Icon3DName;
  active: boolean;
  /** 온보딩 튜토리얼 앵커(data-tutorial) — 없으면 미설정 */
  dataTutorial?: string;
}) {
  return (
    <Link
      href={href}
      data-tutorial={dataTutorial}
      // 클릭 자체를 센다(C576 0013). 같은 탭 재클릭도 re:true 로 기록 — 동작은 그대로
      onClick={() => track(NAV_CLICK_EVENT, navTabProps(to, pathname, active))}
      aria-current={active ? "page" : undefined}
      className={`flex flex-1 flex-col items-center justify-center gap-0.5 pb-2 pt-2 text-xs font-bold transition active:scale-95 ${
        active ? "text-accent-deep" : "text-muted/80"
      }`}
    >
      <Icon3D
        name={icon}
        size={26}
        priority
        className={active ? "" : "opacity-50 grayscale"}
      />
      <span>{label}</span>
    </Link>
  );
}
