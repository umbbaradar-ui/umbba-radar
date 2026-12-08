// ============================================
// 푸시 구독 클라이언트 유틸 — 브라우저 전용 (PushSettings 모달 · PushPromptSheet 공용)
//
// 2026-10 PushPromptSheet(관심 직후 권유) 도입 시 PushSettings 안에 있던
// 상태 감지·권한 요청·구독 저장 로직을 그대로 옮겨 공유한다. 동작은 동일.
// ============================================

import { subscribePushAction, checkPushSubscriptionAction } from "./actions";
import { track } from "@/modules/analytics/service";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const PREF_KEY = "umbba-radar:push-categories";

export const PUSH_CATEGORY_IDS = ["deadline", "new", "my_child", "tips"] as const;

export type PushStatus =
  | "loading"
  | "unsupported"
  | "ios-not-installed"
  | "permission-denied"
  | "need-login" // 이 기기 권한·구독은 있지만 로그인이 안 돼 서버에 없음 → 알림 못 받음
  | "ready" // 지원됨 · 아직 꺼짐
  | "on" // 구독 중
  | "working";

// ============================================
// 상태 감지
// ============================================
export async function detectPushStatus(): Promise<PushStatus> {
  if (typeof window === "undefined") return "loading";
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    if (isIosSafari()) return "ios-not-installed";
    return "unsupported";
  }
  const permission = Notification.permission;
  if (permission === "denied") return "permission-denied";
  try {
    const reg = await withTimeout(navigator.serviceWorker.ready, 8000);
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub && permission === "granted") return verifyOnServer(sub);
    return "ready";
  } catch {
    return "ready";
  }
}

/**
 * 빠른 상태 감지 — 권유 시트용.
 * detectPushStatus 는 `serviceWorker.ready` 를 기다리는데, SW 미등록(dev·등록 실패)이면
 * 영영 resolve 되지 않는다. 권유 판단은 등록 여부만 보면 되니 getRegistration() 사용.
 */
export async function detectPushStatusQuick(): Promise<PushStatus> {
  if (typeof window === "undefined") return "loading";
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    if (isIosDevice() && !isStandalone()) return "ios-not-installed";
    return "unsupported";
  }
  const permission = Notification.permission;
  if (permission === "denied") return "permission-denied";
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg ? await reg.pushManager.getSubscription() : null;
    if (sub && permission === "granted") return verifyOnServer(sub);
    return "ready";
  } catch {
    return "ready";
  }
}

// ============================================
// 켜기 — 로그인 확인 → 권한 요청 → 구독 → 서버 저장. 하나라도 실패하면 subscribed=false + reason.
// (2026-12-08) 예전엔 구독·저장 실패를 조용히 삼키고 '켜짐'으로 보여, 실제로는 서버에
// 구독이 없어 알림이 안 갔다. 이제 서버 저장까지 성공해야만 켜짐이다.
// ============================================
export type EnableFailReason =
  | "login"
  | "permission-default"
  | "permission-denied"
  | "no-vapid"
  | "sw-timeout"
  | "subscribe-failed"
  | "save-failed";

export interface EnableResult {
  permission: NotificationPermission;
  subscribed: boolean;
  reason?: EnableFailReason;
  detail?: string;
}

export async function enablePushOnThisDevice(
  categories: string[] = loadPushPref()
): Promise<EnableResult> {
  const result = await enableInner(categories);
  track("push_enable_result", {
    ok: result.subscribed,
    reason: result.reason ?? null,
    detail: result.detail ? result.detail.slice(0, 120) : null,
    standalone: isStandalone(),
  });
  return result;
}

async function enableInner(categories: string[]): Promise<EnableResult> {
  if (typeof Notification === "undefined" || !("serviceWorker" in navigator)) {
    return { permission: "default", subscribed: false, reason: "subscribe-failed", detail: "unsupported" };
  }
  if (!VAPID_PUBLIC_KEY) {
    return { permission: Notification.permission, subscribed: false, reason: "no-vapid" };
  }
  // 권한 요청은 반드시 탭 직후 첫 await 이어야 한다 — iOS·일부 안드로이드는 다른 await(서버 호출)
  // 뒤에 부르면 '사용자 동작 아님'으로 보고 창을 띄우지 않고 default 를 돌려준다(= 켜자마자 꺼짐).
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    return {
      permission,
      subscribed: false,
      reason: permission === "denied" ? "permission-denied" : "permission-default",
    };
  }
  savePushPref(categories);

  // 서버 구독은 계정(user_id) 기준 — 로그인 안 됐으면 여기서 안내
  const pre = await checkPushSubscriptionAction(null).catch(() => null);
  if (pre && !pre.loggedIn) {
    return { permission, subscribed: false, reason: "login" };
  }

  const reg = await getOrRegisterSW();
  if (!reg) return { permission, subscribed: false, reason: "sw-timeout" };

  let sub: PushSubscription;
  try {
    sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      }));
  } catch (e) {
    return {
      permission,
      subscribed: false,
      reason: "subscribe-failed",
      detail: e instanceof Error ? e.message : String(e),
    };
  }

  try {
    const res = await subscribePushAction({
      ...serializeSubscription(sub),
      categories,
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null,
    });
    if (!res.ok) {
      return {
        permission,
        subscribed: false,
        reason: res.error === "login" ? "login" : "save-failed",
        detail: res.error,
      };
    }
  } catch (e) {
    return {
      permission,
      subscribed: false,
      reason: "save-failed",
      detail: e instanceof Error ? e.message : String(e),
    };
  }
  return { permission, subscribed: true };
}

/** 실패 이유 → 사용자 문구 (쉬운 말) */
export function enableFailMessage(reason: EnableFailReason | undefined): string {
  switch (reason) {
    case "login":
      return "알림은 계정으로 보내드려요. 로그인한 뒤 다시 켜 주세요.";
    case "permission-denied":
      return "휴대폰(브라우저)에서 알림이 막혀 있어요. 설정에서 엄빠레이더 알림을 허용해 주세요.";
    case "permission-default":
      return "알림 허용 창에서 '허용'을 눌러야 켜져요. 창이 안 떴다면 휴대폰 설정 → 애플리케이션 → 엄빠레이더(또는 Chrome) → 알림을 '허용'으로 바꾼 뒤 다시 눌러 주세요.";
    case "sw-timeout":
      return "앱 준비가 덜 됐어요. 화면을 새로고침한 뒤 다시 눌러 주세요.";
    case "subscribe-failed":
      return "이 기기에서 알림 등록이 안 됐어요. 잠시 뒤 다시 눌러 주세요.";
    case "save-failed":
      return "알림 등록을 저장하지 못했어요. 잠시 뒤 다시 눌러 주세요.";
    case "no-vapid":
      return "알림 기능 점검 중이에요. 곧 다시 열어 둘게요.";
    default:
      return "알림을 켜지 못했어요. 잠시 뒤 다시 눌러 주세요.";
  }
}

/** 이 기기 구독이 서버에도 있는지 — 없고 로그인돼 있으면 조용히 다시 저장(복구) */
async function verifyOnServer(sub: PushSubscription): Promise<PushStatus> {
  try {
    const res = await checkPushSubscriptionAction(sub.endpoint);
    if (!res.loggedIn) return "need-login";
    if (res.exists) return "on";
    const saved = await subscribePushAction({
      ...serializeSubscription(sub),
      categories: loadPushPref(),
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null,
    });
    return saved.ok ? "on" : "ready";
  } catch {
    // 서버 확인 실패(오프라인 등) — 기기 기준으로 보여준다
    return "on";
  }
}

/** SW 등록이 없으면 등록하고, 활성화될 때까지 최대 10초 기다린다 */
async function getOrRegisterSW(): Promise<ServiceWorkerRegistration | null> {
  try {
    const existing = await navigator.serviceWorker.getRegistration();
    if (!existing) {
      await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    }
    return await withTimeout(navigator.serviceWorker.ready, 10000);
  } catch {
    return null;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([
    p,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

// ============================================
// 선호(항목) 저장 — localStorage (서버 동기화는 발송 도입 시 후속)
// ============================================
export function loadPushPref(): string[] {
  const all = [...PUSH_CATEGORY_IDS] as string[];
  if (typeof window === "undefined") return all;
  try {
    const raw = window.localStorage.getItem(PREF_KEY);
    if (!raw) return all;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed.filter((x) => typeof x === "string");
    return all;
  } catch {
    return all;
  }
}

export function savePushPref(categories: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREF_KEY, JSON.stringify(categories));
  } catch {
    // 무시
  }
}

// ============================================
// 환경 판별
// ============================================
export function isIosSafari(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isSafari = /Safari/.test(ua) && !/CriOS|FxiOS/.test(ua);
  return isIos && isSafari;
}

/** iOS 기기 (인앱 웹뷰·크롬 포함) */
export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    nav.standalone === true ||
    window.matchMedia?.("(display-mode: standalone)")?.matches === true
  );
}

function urlBase64ToUint8Array(base64String: string): BufferSource {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    view[i] = rawData.charCodeAt(i);
  }
  return view;
}

function serializeSubscription(sub: PushSubscription): {
  endpoint: string;
  p256dh: string;
  auth: string;
} {
  const json = sub.toJSON();
  return {
    endpoint: json.endpoint ?? sub.endpoint,
    p256dh: json.keys?.p256dh ?? "",
    auth: json.keys?.auth ?? "",
  };
}
