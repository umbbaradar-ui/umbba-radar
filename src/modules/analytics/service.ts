// ============================================
// Analytics Service — 클라이언트에서 호출하는 트래킹 API
// /api/track 으로 fetch 전송 (서버에서 service_role로 events 테이블에 삽입)
// ============================================

import { GUIDE_CATALOG } from "@/modules/guide/content/catalog";
import { computeFirstTouch, makeFirstTouchSession, type MiniStore } from "./first-touch";

const ANON_ID_KEY = "umbba-radar:anon-id";
const SURFACE_KEY = "umbba-radar:surface";
const INTERNAL_KEY = "umbba_internal";
const PAGE_VIEW_KEY = "umbba-radar:pv";

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

/**
 * 유입 표면 감지 — 채널별 리텐션·전환 측정용 (2026-08 플레이 출시 대비).
 *   twa     : 구글 플레이 앱(TWA) — 최초 문서 referrer에 android-app:// 마커
 *   pwa     : 홈 화면 설치(안드로이드 PWA·iOS 홈화면 추가) — standalone 표시 모드
 *   browser : 일반 브라우저
 *
 * TWA 마커는 앱 실행 첫 내비게이션에만 찍히고 이후 풀 리로드(OAuth 복귀 등)에서
 * 사라지므로, 최초 감지값을 sessionStorage에 고정해 세션 내내 유지한다.
 */
function getSurface(): string {
  if (!isBrowser()) return "server";
  try {
    const stored = sessionStorage.getItem(SURFACE_KEY);
    if (stored) return stored;
    let surface = "browser";
    if (document.referrer.startsWith("android-app://com.umbba_radar.twa")) {
      surface = "twa";
    } else if (
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      (navigator as { standalone?: boolean }).standalone === true
    ) {
      surface = "pwa";
    }
    sessionStorage.setItem(SURFACE_KEY, surface);
    return surface;
  } catch {
    return "browser";
  }
}

function getAnonId(): string {
  if (!isBrowser()) return "";
  try {
    let id = window.localStorage.getItem(ANON_ID_KEY);
    if (!id) {
      id =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      window.localStorage.setItem(ANON_ID_KEY, id);
    }
    return id;
  } catch {
    return "";
  }
}

/**
 * 내부 트래픽 표식 (C360) — 판정 숫자(카드 노출·클릭·/go 클릭)에서 우리 쪽 방문을 빼기 위한 꼬리표.
 *   ?_int=1 로 한 번 열면 그 브라우저(localStorage)에 고정, ?_int=0 이면 해제
 *   자동화 브라우저(navigator.webdriver — Playwright·Puppeteer·Selenium)는 bot
 * 행은 그대로 보내고 표식만 붙인다. 서버(/api/track)가 UA·Referer로 한 번 더 붙인다(traffic.ts).
 */
function getTrafficFlags(): { internal?: true; bot?: string } {
  if (!isBrowser()) return {};
  const flags: { internal?: true; bot?: string } = {};
  let q: string | null = null;
  try {
    q = new URLSearchParams(window.location.search).get("_int");
  } catch {
    // 무시
  }
  if (q === "1") flags.internal = true; // storage가 막혀도 그 페이지는 표식
  try {
    if (q === "1") window.localStorage.setItem(INTERNAL_KEY, "1");
    else if (q === "0") window.localStorage.removeItem(INTERNAL_KEY);
    else if (window.localStorage.getItem(INTERNAL_KEY) === "1") flags.internal = true;
  } catch {
    // storage 막힘(사파리 개인정보 보호 등) — 쿼리 표식만
  }
  try {
    if (typeof navigator !== "undefined" && navigator.webdriver) flags.bot = "webdriver";
  } catch {
    // 무시
  }
  return flags;
}

// 이벤트가 없는 페이지(홈 등)로 ?_int=1 을 열어도 고정되게, 이 모듈이 로드될 때 한 번 읽어 둔다.
// (InstallBanner 등 (web) 레이아웃 컴포넌트가 이 모듈을 import → 모든 웹 페이지에서 실행)
if (isBrowser()) getTrafficFlags();

/**
 * 첫 방문 출처(C545, 0011) — 세션 첫 track 에만 ft_ref(referrer 호스트만)·ft_land(첫 경로)·ft_utm 을 붙인다.
 * 모듈 로드 = 세션의 첫 페이지 시점에 스냅샷 → 첫 이벤트가 클라이언트 이동 뒤에 나도 랜딩은 첫 페이지.
 * 전체 URL·검색어는 저장하지 않는다(호스트만). 판정 함수는 first-touch.ts(시험 대상).
 * ft_land·ft_utm 은 고정 값만(X308-fix) — 랜딩은 고정 경로·가이드 카탈로그 slug, utm 은 허용 목록 밖이면 "other".
 */
const GUIDE_SLUGS: ReadonlySet<string> = new Set(GUIDE_CATALOG.map((g) => g.slug));
function sessionStore(): MiniStore | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
const currentFirstTouch = () =>
  computeFirstTouch(document.referrer || "", window.location.href, window.location.hostname, GUIDE_SLUGS);
const firstTouch = isBrowser() ? makeFirstTouchSession(sessionStore()) : null;
if (isBrowser() && firstTouch) {
  try {
    firstTouch.snapshot(currentFirstTouch());
  } catch {
    // 무시
  }
}
function takeFirstTouch(): Record<string, unknown> {
  if (!firstTouch) return {};
  try {
    return firstTouch.take(currentFirstTouch) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/**
 * 진입 page_view — 세션(탭)당 1회. (web) 레이아웃의 <FirstTouch/> 가 첫 마운트에 부른다.
 * 대개 세션 첫 이벤트라 ft_* 가 여기에 붙는다. 화면 변화 0.
 */
export function trackPageViewOnce(): void {
  if (!isBrowser()) return;
  try {
    if (window.sessionStorage.getItem(PAGE_VIEW_KEY)) return;
    window.sessionStorage.setItem(PAGE_VIEW_KEY, "1");
  } catch {
    // storage 막힘 — 중복 방지 수단이 없으므로 보내지 않는다(행 폭증 방지)
    return;
  }
  track("page_view");
}

export interface TrackProperties {
  post_id?: string;
  [key: string]: unknown;
}

/**
 * 이벤트 트래킹. 실패는 UX를 깨지 않게 조용히 무시.
 *
 * @example
 *   track('card_click', { post_id: 'abc-123' })
 *   track('source_link_click', { post_id: 'abc-123', source_url: 'https://...' })
 *   track('status_mark', { post_id: 'abc-123', status: 'applied' })
 *   track('filter_change', { stage: 'newborn', type: 'all' })
 *   track('login_attempt', { provider: 'google' })
 */
export function track(event_name: string, properties: TrackProperties = {}): void {
  if (!isBrowser()) return;

  const post_id = properties.post_id ?? null;
  const { post_id: _omit, ...restProps } = properties;
  void _omit;

  // surface는 모든 이벤트에 자동 첨부 (호출부가 명시하면 그 값이 우선)
  // internal·bot 표식은 해당될 때만 붙는다(C360) — 일반 사용자 payload는 그대로
  // ft_*(첫 방문 출처, C545)는 세션 첫 호출에만 붙는다 — 이후 이벤트는 payload 그대로
  const base = { surface: getSurface(), ...restProps };
  const ft = takeFirstTouch();
  let props: Record<string, unknown> = { ...base, ...ft, ...getTrafficFlags() };
  // /api/track 2KB 제한(route.ts) — ft 때문에 넘으면 이 이벤트엔 빼고 다음 이벤트로 넘긴다(행 유실 방지)
  if (Object.keys(ft).length && JSON.stringify(props).length > 2048) {
    props = { ...base, ...getTrafficFlags() };
    firstTouch?.requeue(ft);
  }

  const payload = JSON.stringify({
    event_name,
    anon_id: getAnonId(),
    post_id,
    properties: props,
  });

  // sendBeacon이 가능하면 페이지 이동 직전에도 안전하게 전송
  if (typeof navigator !== "undefined" && navigator.sendBeacon) {
    try {
      const blob = new Blob([payload], { type: "application/json" });
      const ok = navigator.sendBeacon("/api/track", blob);
      if (ok) return;
    } catch {
      // fallthrough to fetch
    }
  }

  // fetch fallback
  try {
    fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
      keepalive: true,
    }).catch(() => {
      // 무시
    });
  } catch {
    // 무시
  }
}
