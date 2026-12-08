"use client";

// ============================================
// 푸시 알림 토글 — 권한 요청 + 구독 등록·해지
//
// 흐름:
//   1. 마운트 시 브라우저 지원 여부 + 현재 구독 상태 감지
//   2. 사용자 토글 ON → Notification.requestPermission → pushManager.subscribe
//      → 서버에 endpoint·p256dh·auth 저장
//   3. 토글 OFF → pushManager 구독 해지 + 서버 DB 제거
//
// 안전 장치:
//   - 미지원 브라우저 → 안내만 노출
//   - iOS Safari + iOS 16.4 미만 → "홈 화면 추가 + iOS 업데이트" 안내
//   - 권한 거부 상태 → "브라우저 설정에서 알림 허용" 안내
// ============================================

import { useEffect, useState } from "react";
import { unsubscribePushAction } from "../actions";
import { enablePushOnThisDevice, enableFailMessage, detectPushStatus } from "../push-client";
import { Icon3D } from "@/shared/ui/Icon3D";

interface Props {
  /** SSR로 미리 받아서 토글 깜빡임 방지 (선택) */
  vapidPublicKey: string;
}

type Status =
  | "loading"
  | "unsupported"
  | "ios-not-installed" // iOS Safari + PWA 미설치
  | "permission-denied"
  | "off"
  | "on"
  | "working";

export function PushToggle({ vapidPublicKey: _vapid }: Props) {
  void _vapid; // 키는 push-client 공용 로직이 env에서 읽는다
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    detectStatus().then(setStatus);
  }, []);

  async function handleToggle() {
    setError(null);
    if (status === "off") {
      await enable();
    } else if (status === "on") {
      await disable();
    }
  }

  async function enable() {
    setStatus("working");
    const res = await enablePushOnThisDevice();
    if (!res.subscribed) {
      if (res.reason === "permission-denied") {
        setStatus("permission-denied");
        return;
      }
      setError(enableFailMessage(res.reason));
      setStatus("off");
      return;
    }
    setStatus("on");
  }

  async function disable() {
    setStatus("working");
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        await unsubscribePushAction(sub.endpoint);
        await sub.unsubscribe();
      }
      setStatus("off");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("on");
    }
  }

  // ============================================
  // 렌더링
  // ============================================
  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm">
      <header className="mb-3 flex items-center justify-between gap-3">
        <div className="flex-1">
          <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Icon3D name="bell" size={18} /> 푸시 알림
          </h2>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
            낮엔 새 맞춤 혜택, 저녁엔 내일 마감되는 관심 카드를 알려드려요.
          </p>
        </div>
        {(status === "off" ||
          status === "on" ||
          status === "working") && (
          <ToggleButton
            isOn={status === "on"}
            isWorking={status === "working"}
            onClick={handleToggle}
          />
        )}
      </header>

      {/* 상태별 안내 */}
      {status === "loading" && (
        <p className="text-xs text-slate-400">상태 확인 중…</p>
      )}
      {status === "unsupported" && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          이 브라우저는 푸시 알림을 지원하지 않아요.
        </p>
      )}
      {status === "ios-not-installed" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-800">
          iOS는 <strong>홈 화면에 추가</strong>한 뒤 켤 수 있어요.
          (iOS 16.4 이상 + Safari → 공유 → 홈 화면에 추가)
        </p>
      )}
      {status === "permission-denied" && (
        <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs leading-relaxed text-rose-700">
          알림이 차단돼 있어요. 브라우저 설정 → 사이트 알림에서
          <strong> umbba-radar.com</strong>을 허용해주세요.
        </p>
      )}
      {status === "on" && !error && (
        <p className="text-xs text-emerald-600">
          ✓ 알림 받는 중 — 낮 12시·저녁 8시에 알려드려요.
        </p>
      )}
      {error && (
        <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </p>
      )}
    </section>
  );
}

// ============================================
// 상태 감지 — push-client 공용(서버 구독 확인 포함)
// ============================================
async function detectStatus(): Promise<Status> {
  const st = await detectPushStatus();
  if (st === "ready" || st === "need-login") return "off";
  return st;
}

// ============================================
// 토스 스타일 토글 버튼
// ============================================
function ToggleButton({
  isOn,
  isWorking,
  onClick,
}: {
  isOn: boolean;
  isWorking: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isWorking}
      role="switch"
      aria-checked={isOn}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${
        isOn ? "bg-accent" : "bg-slate-300"
      } ${isWorking ? "opacity-60" : ""}`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
          isOn ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}
