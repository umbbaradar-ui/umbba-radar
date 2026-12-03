"use client";

// ============================================
// 앱 설치 유도 배너
// - Android(모든 브라우저·인앱 웹뷰): 구글 플레이 링크 → "Google Play에서 설치" (2026-09 정식 출시)
//   PWA 프롬프트는 인스타·카톡 인앱 브라우저에서 안 뜨므로 안드로이드는 스토어로 일원화
// - 데스크탑 Chrome 계열: beforeinstallprompt 이벤트 사용 → "설치하기" 버튼
// - iOS Safari: 이벤트 없음 → "공유 → 홈 화면에 추가" 안내
// - 이미 앱(PWA·TWA)으로 실행 중이거나 최근 닫았으면(7일) 노출 X
// - 페이지 진입 4초 후 노출 (콘텐츠 먼저 보이게)
// ============================================

import { useEffect, useState } from "react";
import { track } from "@/modules/analytics/service";
import {
  PLAY_STORE_URL,
  isAndroid,
  isPWAInstalled,
  markPWAInstalled,
} from "@/shared/utils/pwa";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const STORAGE_KEY = "umbba-install-dismissed-at";
const COOLDOWN_DAYS = 7;
const SHOW_DELAY_MS = 4000;

function isIOS(): boolean {
  if (typeof window === "undefined") return false;
  return /iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function wasRecentlyDismissed(): boolean {
  if (typeof window === "undefined") return false;
  const at = localStorage.getItem(STORAGE_KEY);
  if (!at) return false;
  const ts = parseInt(at, 10);
  if (Number.isNaN(ts)) return false;
  return Date.now() - ts < COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
}

type Variant = "android" | "chrome" | "ios" | null;

export function InstallBanner() {
  const [show, setShow] = useState(false);
  const [variant, setVariant] = useState<Variant>(null);
  const [installEvent, setInstallEvent] =
    useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isPWAInstalled()) return;
    if (wasRecentlyDismissed()) return;

    let timer: ReturnType<typeof setTimeout> | undefined;

    const scheduleShow = () => {
      if (timer) return;
      timer = setTimeout(() => setShow(true), SHOW_DELAY_MS);
    };

    const android = isAndroid();

    const onBefore = (e: Event) => {
      // 브라우저 기본 미니 인포바 억제 → 커스텀 배너 하나만 노출
      e.preventDefault();
      if (android) return; // 안드로이드는 PWA 프롬프트 대신 플레이 스토어
      setInstallEvent(e as BeforeInstallPromptEvent);
      setVariant("chrome");
      scheduleShow();
    };
    window.addEventListener("beforeinstallprompt", onBefore);

    // 안드로이드: 이벤트 유무와 무관하게 플레이 스토어 안내 (인앱 웹뷰 포함)
    if (android) {
      setVariant("android");
      scheduleShow();
    } else if (isIOS()) {
      // iOS Safari는 beforeinstallprompt 미지원 → 즉시 ios variant로 안내
      setVariant("ios");
      scheduleShow();
    }

    // 설치 완료 이벤트(android) — 배너 닫고 쿨다운 저장 + PWA 인식 플래그
    const onInstalled = () => {
      setShow(false);
      markPWAInstalled(); // 다음 방문에서 isPWAInstalled() 즉시 true
      localStorage.setItem(STORAGE_KEY, Date.now().toString());
    };
    window.addEventListener("appinstalled", onInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", onBefore);
      window.removeEventListener("appinstalled", onInstalled);
      if (timer) clearTimeout(timer);
    };
  }, []);

  const dismiss = () => {
    localStorage.setItem(STORAGE_KEY, Date.now().toString());
    setShow(false);
  };

  const handleInstall = async () => {
    if (!installEvent) return;
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === "accepted") {
        setShow(false);
      } else {
        dismiss();
      }
    } catch (err) {
      console.warn("[install] prompt failed:", err);
      dismiss();
    }
  };

  const handlePlayClick = () => {
    track("install_click", { platform: "android", target: "play" });
    // 배너는 닫되 쿨다운 저장 — 스토어에서 설치하면 appinstalled가 안 오므로
    // 다음 방문(브라우저)에서 7일간 재노출 안 함
    localStorage.setItem(STORAGE_KEY, Date.now().toString());
    setShow(false);
  };

  if (!show || !variant) return null;

  return (
    <div
      className="pb-safe fixed inset-x-3 bottom-[88px] z-40 md:inset-x-auto md:bottom-4 md:right-4 md:max-w-sm"
      role="dialog"
      aria-label="앱 설치 안내"
    >
      <div className="rounded-2xl border border-rose-100 bg-white p-4 shadow-[0_10px_30px_rgba(15,23,42,0.15)]">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-rose-100 to-amber-100">
            {/* 마스코트 — 브랜드 통일 (📡 emoji 대체) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/bear-mascot-280.webp"
              alt=""
              width={36}
              height={36}
              className="rounded-lg"
            />
          </div>
          <div className="flex-1">
            <p className="text-sm font-bold tracking-tight text-slate-900">
              엄빠레이더 앱으로 설치하기
            </p>
            {variant === "android" ? (
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                Google Play 정식 앱으로 매일 새 혜택을 빠르게 확인하세요
              </p>
            ) : variant === "chrome" ? (
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                홈 화면에 추가하면 매번 빠르게 확인할 수 있어요
              </p>
            ) : (
              <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
                Safari 하단{" "}
                <span className="font-bold text-slate-900">공유 ⎋</span> 누르고{" "}
                <span className="font-bold text-slate-900">
                  &quot;홈 화면에 추가&quot;
                </span>
                를 선택해주세요
              </p>
            )}
            <div className="mt-3 flex gap-2">
              {variant === "android" && (
                <a
                  href={PLAY_STORE_URL}
                  onClick={handlePlayClick}
                  className="rounded-full bg-rose-500 px-4 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-600"
                >
                  Google Play에서 설치
                </a>
              )}
              {variant === "chrome" && (
                <button
                  type="button"
                  onClick={handleInstall}
                  className="rounded-full bg-rose-500 px-4 py-1.5 text-xs font-bold text-white shadow-sm transition hover:bg-rose-600"
                >
                  설치하기
                </button>
              )}
              <button
                type="button"
                onClick={dismiss}
                className="rounded-full bg-slate-100 px-4 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-200"
              >
                나중에
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={dismiss}
            aria-label="닫기"
            className="text-slate-300 transition hover:text-slate-500"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}
