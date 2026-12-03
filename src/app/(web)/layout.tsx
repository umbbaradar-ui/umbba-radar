// ============================================
// (web) 채널 레이아웃 — 데스크탑 상단 네비 + 모바일 하단 탭 네비
// ============================================

import Link from "next/link";
import { getCurrentUser } from "@/modules/user/service";
import { UserMenu } from "@/modules/user/ui/UserMenu";
import { Logo } from "@/shared/ui/Logo";
import { BottomTabNav } from "./_components/BottomTabNav";
import { SplashScreen } from "./_components/SplashScreen";
import { ServiceWorkerRegister } from "./_components/ServiceWorkerRegister";
import { InstallBanner } from "./_components/InstallBanner";
import { InAppBrowserBanner } from "./_components/InAppBrowserBanner";
import { FirstTouch } from "@/modules/analytics/ui/FirstTouch";
import { InstallNavChip } from "@/modules/user/ui/InstallActions";
import { MigrationOnLogin } from "@/modules/personalization/ui/MigrationOnLogin";
import { TutorialGate } from "@/modules/onboarding/ui/TutorialGate";
import { NotificationBell } from "./_components/NotificationBell";
import { getNotifications } from "@/modules/personalization/service-server";

export default async function WebLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();

  // 알림 벨 배지용 — 가장 최근 알림 시간만 헤더에 전달 (실제 목록은 /notifications에서)
  const notifications = user ? await getNotifications() : [];
  const latestNotifEventAt = notifications[0]?.eventAt ?? null;

  return (
    <>
      {/* fixed 컴포넌트는 wrapper 밖 (body 직속 자식) — 어떤 부모의 stacking
          context에도 영향 안 받게. 특히 BottomTabNav가 컨텐츠와 함께 스크롤
          되는 모바일 브라우저 버그 회피. */}
      <SplashScreen />
      <ServiceWorkerRegister />
      {/* 진입 page_view 세션당 1회 + 첫 방문 출처(C545) — 렌더 0 */}
      <FirstTouch />
      <InstallBanner />
      {user && <MigrationOnLogin userId={user.id} />}
      <TutorialGate />

      {/* 본문 wrapper — sticky footer 패턴 (이전엔 body가 flex였으나
          fixed 자식 호환성 위해 wrapper로 분리) */}
      {/* 사용자 화면 팔레트 표식 — globals.css가 이 표식이 있는 페이지(포털 모달 포함)에서만
          slate·rose를 브랜드 톤으로 바꾼다. 관리자 화면엔 없음. */}
      <span className="umbba-web-mark hidden" aria-hidden="true" />
      <div className="umbba-web flex min-h-dvh flex-col">

      {/* 인앱 웹뷰(인스타·네이버·카톡) 탈출 배너 — 해당 UA에서만, 닫으면 세션 동안 숨김 */}
      <InAppBrowserBanner />

      {/* 데스크탑 상단 네비 (md+에서만 보임) */}
      <nav className="sticky top-0 z-20 hidden border-b border-line bg-white/85 backdrop-blur md:block">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5">
          <Link
            href="/"
            className="font-round flex items-center gap-2 text-lg tracking-tight text-cocoa"
          >
            <Logo size={30} priority className="border-2 border-white shadow-[0_2px_6px_rgba(200,90,110,0.25)]" />
            <span>엄빠레이더</span>
          </Link>
          <div className="flex items-center gap-1 text-sm">
            <Link
              href="/"
              className="rounded-full px-3 py-1.5 font-medium text-slate-600 transition hover:bg-blush/60 hover:text-slate-900"
            >
              홈
            </Link>
            <Link
              href="/explore"
              className="rounded-full px-3 py-1.5 font-medium text-slate-600 transition hover:bg-blush/60 hover:text-slate-900"
            >
              탐색
            </Link>
            <Link
              href="/my"
              data-tutorial="tab-my"
              className="rounded-full px-3 py-1.5 font-medium text-slate-600 transition hover:bg-blush/60 hover:text-slate-900"
            >
              내 레이더
            </Link>
            <Link
              href="/archive"
              className="rounded-full px-3 py-1.5 font-medium text-slate-600 transition hover:bg-blush/60 hover:text-slate-900"
            >
              지난 이벤트
            </Link>
            <Link
              href="/submit"
              className="rounded-full bg-blush px-3 py-1.5 font-medium text-rose-700 transition hover:bg-rose-100"
            >
              제보하기
            </Link>
            <div className="ml-1">
              <InstallNavChip variant="desktop" />
            </div>
            <div className="ml-1">
              <NotificationBell
                latestEventAt={latestNotifEventAt}
                variant="desktop"
              />
            </div>
            <div className="ml-2">
              <UserMenu user={user} />
            </div>
          </div>
        </div>
      </nav>

      {/* 모바일 상단 미니 헤더 (md 미만에서만) */}
      <div className="pt-safe sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur md:hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <Link
            href="/"
            className="font-round flex shrink-0 items-center gap-2 text-lg tracking-tight text-cocoa"
          >
            <Logo size={30} priority className="border-2 border-white shadow-[0_2px_6px_rgba(200,90,110,0.25)]" />
            <span>엄빠레이더</span>
          </Link>
          <div className="flex items-center gap-1">
            {/* 미설치·미지원이면 자동으로 숨겨짐 → 설치한 사용자에겐 노출 X */}
            <InstallNavChip variant="mobile" />
            <NotificationBell
              latestEventAt={latestNotifEventAt}
              variant="mobile"
            />
          </div>
        </div>
      </div>

      {/* 본문 — flex-1로 footer를 하단으로 밀고, 모바일은 하단 탭에 가려지지 않게 pb-20 */}
      <div className="flex-1 pb-20 md:pb-0">{children}</div>

      {/* 데스크탑 푸터 (모바일에선 하단 탭이 푸터 역할) */}
      <footer className="mx-auto hidden max-w-6xl px-4 py-10 text-center text-xs text-slate-400 md:block">
        <p>엄빠레이더 · 부모님 대신 스캔 중</p>
        <p className="mt-2 space-x-3">
          <Link href="/submit" className="hover:text-slate-600 hover:underline">
            혜택 제보하기
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/archive" className="hover:text-slate-600 hover:underline">
            지난 이벤트
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/business" className="hover:text-slate-600 hover:underline">
            업체·브랜드 문의
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/about/partners" className="hover:text-slate-600 hover:underline">
            광고·제휴 안내
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/terms" className="hover:text-slate-600 hover:underline">
            이용약관
          </Link>
          <span aria-hidden="true">·</span>
          <Link href="/privacy" className="hover:text-slate-600 hover:underline">
            개인정보처리방침
          </Link>
        </p>
      </footer>

      </div>
      {/* /본문 wrapper — BottomTabNav는 wrapper 밖, body 직속 자식으로 마운트 */}

      {/* 모바일 하단 탭 네비 (fixed, viewport 기준 고정) */}
      <BottomTabNav />
    </>
  );
}
