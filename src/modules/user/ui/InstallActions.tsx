"use client";

// ============================================
// 앱 설치 진입점 — 더보기 시트 + GNB 두 곳에서 사용
//
// 동작 원칙:
// - 이미 설치(standalone — PWA·플레이 TWA 모두)면 모든 진입점 숨김
// - 아니면 항상 노출 (브라우저가 PWA 지원하든 안 하든, 사용자한테 결정권을 줌)
// - 클릭 시 최선책 시도:
//   Android → 구글 플레이 스토어(2026-09 정식 출시, 인앱 웹뷰에서도 열림)
//   → 네이티브 prompt(데스크탑) → iOS 가이드 → 일반 브라우저 메뉴 안내
//
// ⚠️ 모달은 createPortal로 document.body에 직접 마운트.
//    모바일 헤더의 backdrop-blur·더보기 시트의 transform이
//    CSS containing block을 만들어서 자식의 fixed positioning을 깨뜨림.
//    portal로 escape해서 viewport 기준 정확히 위치 잡음.
// ============================================

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { track } from "@/modules/analytics/service";
import {
  PLAY_STORE_URL,
  isAndroid,
  isPWAInstalled,
  markPWAInstalled,
} from "@/shared/utils/pwa";
import { Icon3D } from "@/shared/ui/Icon3D";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type InstallState = "loading" | "installed" | "visible";

function detectIOS(): boolean {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ 는 데스크탑 UA 보내지만 터치 디바이스 → 보조 판별
  if (/Mac/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1) return true;
  return false;
}

/** mount 후에만 true → SSR hydration mismatch 방지 (portal용) */
function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted;
}

function useInstall() {
  const [state, setState] = useState<InstallState>("loading");
  const [android, setAndroid] = useState(false);
  const promptRef = useRef<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    if (isPWAInstalled()) {
      setState("installed");
      return;
    }

    // 설치 안 됐으면 일단 노출 시작 (이벤트 기다림 X)
    setAndroid(isAndroid());
    setState("visible");

    const onBefore = (e: Event) => {
      e.preventDefault();
      promptRef.current = e as BeforeInstallPromptEvent;
    };
    window.addEventListener("beforeinstallprompt", onBefore);

    const onInstalled = () => {
      promptRef.current = null;
      markPWAInstalled(); // 다음 방문(다른 컨텍스트 포함)에서도 인식되도록 플래그 저장
      setState("installed");
    };
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBefore);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  return { state, android, promptRef };
}

// ============================================
// Portal 래퍼 — 모든 모달을 document.body 직속으로 마운트
// 모바일 헤더의 backdrop-blur·시트의 transform이 만드는 containing block 회피
// ============================================
function ModalPortal({ children }: { children: React.ReactNode }) {
  const mounted = useMounted();
  if (!mounted) return null;
  return createPortal(children, document.body);
}

/** 공통 모달 셸 — 모바일 하단 카드 / 데스크탑 중앙 카드, body 포털로 항상 viewport 기준 */
function ModalShell({
  onClose,
  children,
}: {
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <ModalPortal>
      {/* 딤 */}
      <div
        className="fixed inset-0 z-[1000] bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />
      {/* 카드: 모바일 하단 fixed bottom, 데스크탑 중앙 */}
      <div
        className="pb-safe fixed inset-x-3 bottom-3 z-[1001] rounded-2xl bg-white p-5 shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-w-sm sm:-translate-x-1/2 sm:-translate-y-1/2"
        role="dialog"
        aria-modal="true"
      >
        {children}
      </div>
    </ModalPortal>
  );
}

// ============================================
// 모달 1: iOS Safari 가이드
// ============================================
function IOSGuideModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalShell onClose={onClose}>
      <div className="flex items-start gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-100 to-cream">
          <Icon3D name="phone" size={30} />
        </div>
        <div className="flex-1">
          <h3 className="text-base font-extrabold tracking-tight text-slate-900">
            iOS Safari에서 홈 화면에 추가
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            Safari 하단의{" "}
            <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-bold text-slate-700">
              공유 ⎋
            </span>{" "}
            버튼을 눌러주세요.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            메뉴에서{" "}
            <span className="font-bold text-slate-900">
              &quot;홈 화면에 추가&quot;
            </span>
            를 선택하면 끝!
          </p>
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
            일반 앱처럼 홈 화면 아이콘에서 바로 들어올 수 있어요.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="mt-4 w-full rounded-xl bg-cocoa px-4 py-3 text-sm font-bold text-white hover:bg-slate-800"
      >
        확인
      </button>
    </ModalShell>
  );
}

// ============================================
// 모달 2: Android/Desktop 일반 가이드
// ============================================
function ManualGuideModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalShell onClose={onClose}>
      <div className="flex items-start gap-3">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-100 to-cream">
          <Icon3D name="phone" size={30} />
        </div>
        <div className="flex-1">
          <h3 className="text-base font-extrabold tracking-tight text-slate-900">
            앱처럼 홈 화면에 추가
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            브라우저 우측 상단{" "}
            <span className="inline-block rounded bg-slate-100 px-1.5 py-0.5 font-bold text-slate-700">
              ⋮ 메뉴
            </span>{" "}
            를 눌러주세요.
          </p>
          <p className="mt-2 text-xs leading-relaxed text-slate-600">
            <span className="font-bold text-slate-900">
              &quot;앱 설치&quot;
            </span>{" "}
            또는{" "}
            <span className="font-bold text-slate-900">
              &quot;홈 화면에 추가&quot;
            </span>{" "}
            항목 선택.
          </p>
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
            Chrome·Samsung Internet·Edge 등에서 같은 메뉴를 찾을 수 있어요.
            일부 브라우저(Firefox 모바일)는 지원 안 함.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        className="mt-4 w-full rounded-xl bg-cocoa px-4 py-3 text-sm font-bold text-white hover:bg-slate-800"
      >
        확인
      </button>
    </ModalShell>
  );
}

// ============================================
// 공통 클릭 핸들러 hook
// ============================================
function useInstallHandler() {
  const { state, android, promptRef } = useInstall();
  const [iosOpen, setIosOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  const handleClick = async () => {
    // 0. 안드로이드 → 구글 플레이 (인스타·카톡 인앱 웹뷰에서도 https 링크로 열림)
    if (android) {
      track("install_click", { platform: "android", target: "play" });
      window.location.assign(PLAY_STORE_URL);
      return;
    }
    // 1. 네이티브 prompt 가능하면 우선 시도 (데스크탑 Chrome 정상 케이스)
    if (promptRef.current) {
      try {
        await promptRef.current.prompt();
        return;
      } catch (err) {
        console.warn("[install] prompt failed:", err);
      }
    }
    // 2. iOS면 iOS 가이드
    if (detectIOS()) {
      setIosOpen(true);
      return;
    }
    // 3. 그 외 (Android Chrome 이벤트 못 받음 + Firefox 등)
    setManualOpen(true);
  };

  return {
    state,
    android,
    handleClick,
    modal: (
      <>
        {iosOpen && <IOSGuideModal onClose={() => setIosOpen(false)} />}
        {manualOpen && <ManualGuideModal onClose={() => setManualOpen(false)} />}
      </>
    ),
  };
}

// ============================================
// 더보기 시트 안에 들어가는 메뉴 항목
// ============================================
interface SheetEntryProps {
  onClick?: () => void;
}

export function InstallSheetEntry({ onClick }: SheetEntryProps) {
  const { state, android, handleClick, modal } = useInstallHandler();

  if (state === "installed" || state === "loading") return null;

  const onPress = () => {
    // 시트 닫기 애니메이션(300ms) 끝난 후 모달 띄움 — 두 애니메이션 겹침 방지
    onClick?.();
    setTimeout(() => {
      handleClick();
    }, 320);
  };

  return (
    <>
      <button
        type="button"
        onClick={onPress}
        className="flex w-full items-center gap-3 rounded-xl bg-gradient-to-r from-rose-50 to-cream px-3 py-3 text-left text-sm font-semibold text-rose-900 transition hover:from-rose-100 hover:to-cream"
      >
        <Icon3D name="phone" size={20} />
        <span className="flex-1">
          {android ? "Google Play에서 앱 설치" : "홈 화면에 추가하기"}
          <span className="ml-1.5 rounded-full bg-rose-200 px-1.5 py-0.5 text-xs font-bold text-rose-800">
            {android ? "정식앱" : "앱처럼"}
          </span>
        </span>
        <span aria-hidden="true" className="text-xs text-rose-600">
          →
        </span>
      </button>
      {modal}
    </>
  );
}

// ============================================
// '전체' 화면 바로가기 칸 — 더보기 시트 항목과 같은 동작(설치 상태면 숨김)
// ============================================
export function InstallQuickTile({
  children,
  className,
  navTile,
}: {
  /** 칸 안 내용(아이콘 + 라벨) — 화면 쪽에서 모양을 정한다 */
  children: React.ReactNode;
  className?: string;
  /** '메뉴' 칸 클릭 이벤트 key(C576 0013) — data-nav-tile 로만 붙는다(동작 변화 없음) */
  navTile?: string;
}) {
  const { state, handleClick, modal } = useInstallHandler();

  if (state === "installed" || state === "loading") return null;

  return (
    <>
      <button type="button" onClick={handleClick} className={className} data-nav-tile={navTile}>
        {children}
      </button>
      {modal}
    </>
  );
}

// ============================================
// GNB용 작은 칩 (데스크탑·모바일 variant)
// ============================================
interface NavChipProps {
  variant?: "desktop" | "mobile";
}

export function InstallNavChip({ variant = "desktop" }: NavChipProps) {
  const { state, handleClick, modal } = useInstallHandler();

  if (state === "installed" || state === "loading") return null;

  if (variant === "mobile") {
    return (
      <>
        <button
          type="button"
          onClick={handleClick}
          aria-label="홈 화면에 추가"
          className="flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 transition active:scale-95"
        >
          <Icon3D name="phone" size={14} />
          <span>앱 설치</span>
        </button>
        {modal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="flex items-center gap-1.5 rounded-full bg-gradient-to-r from-rose-100 to-cream px-3 py-1.5 text-sm font-bold text-rose-700 transition hover:from-rose-200 hover:to-cream"
      >
        <Icon3D name="phone" size={18} />
        <span>앱 설치하기</span>
      </button>
      {modal}
    </>
  );
}
