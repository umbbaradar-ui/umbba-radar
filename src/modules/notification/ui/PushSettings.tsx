"use client";

// ============================================
// 푸시 알림 설정 — 더보기 시트/유도 배너에서 진입하는 모달.
// 상단 "이 기기에서 알림 받기" 마스터 토글 + "받을 알림 종류" 종류별 토글.
// 직관적 ON/OFF (토스 스타일 스위치).
//
// 현재: 발송 인프라(VAPID·발송 cron) 순차 도입 중 → 구독이 실패해도 권한·선호는
//       저장하고 "곧 시작" 안내. VAPID 켜지면 그대로 동작.
//
// ⚠️ 모달은 createPortal(body) — 시트 transform/헤더 backdrop-blur 회피.
// ============================================

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { unsubscribePushAction, updatePushCategoriesAction } from "../actions";
import { Icon3D, type Icon3DName } from "@/shared/ui/Icon3D";
import {
  detectPushStatusQuick,
  detectPushStatus as detectStatus,
  enablePushOnThisDevice,
  enableFailMessage,
  loadPushPref as loadPref,
  savePushPref as savePref,
  type PushStatus as Status,
} from "../push-client";

const PROMO_DISMISS_KEY = "umbba-radar:push-promo-dismissed";

const CATEGORIES = [
  { id: "deadline", icon: "clock", label: "마감 임박", desc: "관심 카드 마감 1일 전 알려드려요" },
  { id: "new", icon: "gift", label: "새 협찬·체험단", desc: "새 혜택이 올라오면 알려드려요" },
  { id: "my_child", icon: "heart", label: "내 아이 맞춤", desc: "우리 아이 시기 맞춤 혜택" },
  { id: "tips", icon: "sparkles", label: "후기·꿀팁", desc: "엄빠 꿀정보를 알려드려요" },
] as const satisfies readonly { id: string; icon: Icon3DName; label: string; desc: string }[];

const ALL_IDS = CATEGORIES.map((c) => c.id);

// ============================================
// 진입 버튼 (더보기 시트 안)
// ============================================
export function PushSettingsEntry({ onOpen }: { onOpen?: () => void }) {
  const [open, setOpen] = useState(false);

  function handle() {
    onOpen?.();
    setTimeout(() => setOpen(true), 320);
  }

  return (
    <>
      <button
        type="button"
        onClick={handle}
        className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm text-slate-700 hover:bg-slate-50"
      >
        <Icon3D name="bell" size={20} />
        <span>푸시 알림 설정</span>
      </button>
      {open && <PushSettingsModal onClose={() => setOpen(false)} />}
    </>
  );
}

// ============================================
// '전체' 화면 설정 줄 — 같은 모달을 열고, 오른쪽에 현재 상태를 짧게 보여준다
// (2026-12-03 디자인 개편: 더보기 시트 → 전체 화면)
// ============================================
/** navTile: '메뉴' 칸 클릭 이벤트 key(C576 0013) — data-nav-tile 로만 붙는다(동작 변화 없음) */
export function PushSettingsRow({ navTile }: { navTile?: string } = {}) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<Status>("loading");

  useEffect(() => {
    detectPushStatusQuick().then(setStatus);
  }, [open]);

  const label =
    status === "on"
      ? "켜짐"
      : status === "loading"
        ? ""
        : status === "unsupported"
          ? "이 브라우저 미지원"
          : status === "ios-not-installed"
            ? "홈 화면 추가 후 가능"
            : status === "permission-denied"
              ? "차단됨"
              : status === "need-login"
                ? "로그인 필요"
                : "꺼짐";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-nav-tile={navTile}
        className="flex w-full items-center gap-2.5 px-4 py-3.5 text-left text-sm font-semibold text-cocoa transition active:bg-paper"
      >
        <Icon3D name="bell" size={22} />
        <span className="flex-1">푸시 알림 설정</span>
        <span className="text-xs font-medium text-muted">
          {label} <span aria-hidden="true">›</span>
        </span>
      </button>
      {open && <PushSettingsModal onClose={() => setOpen(false)} />}
    </>
  );
}

// ============================================
// 유도 배너 — /notifications·/my 등에서 푸시 켜기 권유.
// 이미 구독 중(on)·미지원·iOS미설치면 숨김. 세션 내 닫으면 다시 안 뜸.
// ============================================
export function PushPromptCard({ desc }: { desc?: string }) {
  const [status, setStatus] = useState<Status>("loading");
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(PROMO_DISMISS_KEY) === "1") {
        setDismissed(true);
        return;
      }
    } catch {
      // 무시
    }
    detectStatus().then(setStatus);
  }, []);

  if (
    dismissed ||
    status === "loading" ||
    status === "on" ||
    status === "unsupported" ||
    status === "ios-not-installed"
  ) {
    return null;
  }

  function dismiss() {
    try {
      sessionStorage.setItem(PROMO_DISMISS_KEY, "1");
    } catch {
      // 무시
    }
    setDismissed(true);
  }

  return (
    <>
      <div className="mb-4 flex items-center gap-3 rounded-2xl border border-rose-100 bg-gradient-to-r from-rose-50 to-cream px-4 py-3">
        <Icon3D name="bell" size={30} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-slate-900">푸시 알림 받기</p>
          <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
            {desc ?? "새 맞춤·마감 임박 소식을 폰으로 받아보세요."}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="shrink-0 rounded-full bg-accent px-3.5 py-2 text-xs font-bold text-white transition hover:bg-accent-deep"
        >
          켜기
        </button>
        <button
          type="button"
          onClick={dismiss}
          aria-label="닫기"
          className="shrink-0 rounded-full p-1 text-slate-400 transition hover:bg-white/60 hover:text-slate-600"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
            <line x1="6" y1="6" x2="18" y2="18" />
            <line x1="18" y1="6" x2="6" y2="18" />
          </svg>
        </button>
      </div>
      {open && <PushSettingsModal onClose={() => setOpen(false)} />}
    </>
  );
}

// ============================================
// 설정 모달 — 마스터 토글 + 종류별 토글
// ============================================
function PushSettingsModal({ onClose }: { onClose: () => void }) {
  const [mounted, setMounted] = useState(false);
  const [status, setStatus] = useState<Status>("loading");
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>(ALL_IDS);

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    setSelected(loadPref());
    detectStatus().then(setStatus);
  }, []);

  async function enable(categories: string[]) {
    setError(null);
    setStatus("working");
    try {
      // 권한 요청 → 선호 저장 → 구독·서버 저장 (push-client 공용 로직)
      const res = await enablePushOnThisDevice(categories);
      if (!res.subscribed) {
        setStatus(
          res.reason === "permission-denied"
            ? "permission-denied"
            : res.reason === "login"
              ? "need-login"
              : "ready"
        );
        if (res.reason !== "permission-denied") setError(enableFailMessage(res.reason));
        return;
      }
      setStatus("on");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("ready");
    }
  }

  async function disable() {
    setError(null);
    setStatus("working");
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          try {
            await unsubscribePushAction(sub.endpoint);
          } catch {
            // 서버 해지 실패 무시
          }
          await sub.unsubscribe();
        }
      }
      setStatus("ready");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus("on");
    }
  }

  function toggleMaster() {
    if (status === "on") disable();
    else enable(selected);
  }

  function toggleCategory(id: string) {
    const next = selected.includes(id)
      ? selected.filter((x) => x !== id)
      : [...selected, id];
    setSelected(next);
    savePref(next);
    // 켜져 있으면 서버에도 반영 — 발송 cron은 서버 값을 읽는다
    if (status === "on" && "serviceWorker" in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => reg?.pushManager.getSubscription())
        .then((sub) => (sub ? updatePushCategoriesAction(sub.endpoint, next) : null))
        .catch(() => null);
    }
  }

  if (!mounted) return null;

  const masterOn = status === "on";
  const masterDisabled =
    status === "loading" ||
    status === "working" ||
    status === "unsupported" ||
    status === "ios-not-installed" ||
    status === "permission-denied";
  const catDisabled =
    status === "loading" ||
    status === "unsupported" ||
    status === "ios-not-installed";

  return createPortal(
    <>
      <div
        className="fixed inset-0 z-[1000] bg-black/50"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className="pb-safe fixed inset-x-3 bottom-3 z-[1001] max-h-[85vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-w-sm sm:-translate-x-1/2 sm:-translate-y-1/2"
        role="dialog"
        aria-modal="true"
        aria-label="푸시 알림 설정"
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-base font-extrabold tracking-tight text-slate-900">
            <Icon3D name="bell" size={20} /> 푸시 알림 설정
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="-mr-1 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          </button>
        </div>

        {/* 마스터 토글 */}
        <div className="rounded-2xl border border-slate-100 bg-slate-50/60 px-4 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900">
                이 기기에서 알림 받기
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                {masterSubtext(status)}
              </p>
            </div>
            <Toggle on={masterOn} disabled={masterDisabled} onClick={toggleMaster} />
          </div>
        </div>

        {/* 종류별 토글 */}
        <p className="mb-1.5 mt-4 px-1 text-xs font-bold tracking-wide text-slate-400">
          받을 알림 종류
        </p>
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-white">
          {CATEGORIES.map((c) => (
            <div
              key={c.id}
              className="flex items-center justify-between gap-3 px-3.5 py-3"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Icon3D name={c.icon} size={24} />
                <div className="min-w-0">
                  <p className="text-[13px] font-bold text-slate-800">
                    {c.label}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-slate-400">
                    {c.desc}
                  </p>
                </div>
              </div>
              <Toggle
                on={selected.includes(c.id)}
                disabled={catDisabled}
                onClick={() => toggleCategory(c.id)}
              />
            </div>
          ))}
        </div>

        {status === "permission-denied" && (
          <div className="mt-3 rounded-xl bg-rose-50 px-3.5 py-3">
            <p className="text-xs font-bold text-rose-800">
              브라우저에서 알림이 차단돼 있어요
            </p>
            <p className="mt-1 text-xs leading-relaxed text-rose-700">
              한 번 차단하면 앱에서 바로 못 켜요(브라우저 보안). 아래처럼 직접
              풀어주세요:
            </p>
            <ol className="mt-1.5 list-decimal space-y-0.5 pl-4 text-xs leading-relaxed text-rose-700">
              <li>
                주소창 왼쪽 <strong>자물쇠</strong>(또는 <strong>ⓘ</strong>) 탭
              </li>
              <li>
                <strong>알림</strong>(권한) → <strong>허용</strong>으로 변경
              </li>
              <li>
                아래 <strong>다시 확인</strong> 누르기
              </li>
            </ol>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setStatus("loading");
                detectStatus().then(setStatus);
              }}
              className="mt-2.5 w-full rounded-lg bg-accent px-4 py-2 text-xs font-bold text-white transition hover:bg-accent-deep"
            >
              다시 확인
            </button>
          </div>
        )}

        {status === "need-login" && (
          <div className="mt-3 rounded-xl bg-amber-50 px-3.5 py-3">
            <p className="text-xs leading-relaxed text-amber-800">
              알림은 계정으로 보내드려요. 로그인하면 이 기기로 바로 받을 수 있어요.
            </p>
            <a
              href="/login?next=/more"
              className="mt-2 block w-full rounded-lg bg-accent px-4 py-2 text-center text-xs font-bold text-white"
            >
              로그인하기
            </a>
          </div>
        )}

        <p className="mt-3 px-1 text-xs leading-relaxed text-slate-400">
          낮 12시엔 새 맞춤 혜택, 저녁 8시엔 내일 마감되는 관심 카드를 알려드려요. 밤
          9시~아침 8시엔 보내지 않아요.
        </p>

        {error && (
          <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </p>
        )}
      </div>
    </>,
    document.body
  );
}

function masterSubtext(status: Status): string {
  switch (status) {
    case "on":
      return "켜져 있어요 · 마감·새 혜택을 폰으로 받아요";
    case "working":
      return "처리 중…";
    case "permission-denied":
      return "브라우저에서 차단됨";
    case "unsupported":
      return "이 브라우저는 푸시를 지원하지 않아요";
    case "ios-not-installed":
      return "홈 화면에 추가한 뒤 켤 수 있어요";
    case "loading":
      return "상태 확인 중…";
    case "need-login":
      return "로그인하면 알림을 받을 수 있어요";
    default:
      return "꺼져 있어요 · 켜면 알림을 받아요";
  }
}

// ============================================
// 토글 스위치 (토스 스타일)
// ============================================
function Toggle({
  on,
  disabled,
  onClick,
}: {
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      role="switch"
      aria-checked={on}
      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${
        on ? "bg-accent" : "bg-slate-300"
      } ${disabled ? "opacity-40" : ""}`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${
          on ? "translate-x-6" : "translate-x-1"
        }`}
      />
    </button>
  );
}
