// ============================================
// 첫 방문 출처(first touch) 판정 — 순수 함수 (C545, 패치 0011)
// 세션(탭)의 첫 track 호출에만 붙는 ft_ref·ft_land·ft_utm 을 만든다.
//   ft_ref  : document.referrer 의 "호스트만" (경로·쿼리 = 검색어·개인정보는 저장하지 않음)
//             우리 도메인(같은 사이트 새 탭·내부 이동)  → 첫 방문이 아니므로 ft 전체를 붙이지 않음(null)
//             TWA 마커(android-app://com.umbba_radar.twa) → ft_ref 만 생략(surface=twa 가 이미 출처)
//             다른 앱 마커(android-app://com.google.android.googlequicksearchbox 등) → 패키지명이 호스트로 남음
//             Supabase·OAuth 복귀 호스트 → ft_ref 생략(출처 아님)
//   ft_land : 첫 location.pathname 을 "고정 값"으로만 남긴다(X308-fix — 임의 경로·식별자 저장 금지).
//             /post/{id} → "/post" (카드 id 는 같은 행의 events.referer 에 이미 있음)
//             /guide/{slug} → 가이드 카탈로그(GUIDE_CATALOG)에 있는 slug 만 그대로, 없으면 "/guide/other"
//             LAND_PATHS(웹 고정 경로) → 그대로(끝 / 제거) · 그 밖 → "/other"
//   ft_utm  : utm_source/medium/campaign 을 허용 목록 값(소문자)으로만 — 목록 밖은 "other"(이메일·URL·이름이 들어와도 원문 0).
// 이 파일은 import 가 없다 — 시험(검증-0011/test_first_touch.mjs)이 typescript 로 바로 변환해 쓴다.
// 가이드 slug 목록은 호출부(service.ts)가 content/catalog 에서 넘긴다.
// ============================================

export const OUR_HOSTS = ["umbba-radar.com", "www.umbba-radar.com"];
export const TWA_HOST = "com.umbba_radar.twa";
/** 출처가 아니라 로그인 왕복에서 생기는 referrer (첫 이벤트가 OAuth 복귀 직후일 때) */
const AUTH_HOST_RE = /(^|\.)(supabase\.co|accounts\.google\.com|kauth\.kakao\.com|nid\.naver\.com|appleid\.apple\.com)$/;
export const FT_MAX = 64;

export interface FirstTouch {
  ft_ref?: string;
  ft_land: string;
  ft_utm?: { source?: string; medium?: string; campaign?: string };
}

const cut = (s: string) => s.slice(0, FT_MAX);

/** 웹 고정 경로 — src/app/(web) 의 page.tsx 중 동적 세그먼트가 없는 것 */
export const LAND_PATHS: ReadonlySet<string> = new Set([
  "/", "/about/partners", "/account-deletion", "/archive", "/business", "/business/thanks",
  "/explore", "/go", "/guide", "/login", "/login/email", "/me", "/more", "/my", "/notifications",
  "/privacy", "/signup", "/signup/email", "/signup/profile", "/signup/verify", "/submit",
  "/submit/thanks", "/terms",
]);
export const LAND_OTHER = "/other";
export const GUIDE_OTHER = "/guide/other";

/** utm 허용 값 — 우리가 실제로 거는 링크 규칙(자연유입/방안-20261008, go 허브) + 자동 부착(chatgpt.com) + 흔한 채널 분류. 밖은 "other" */
export const UTM_OTHER = "other";
export const UTM_ALLOW: Readonly<Record<"source" | "medium" | "campaign", ReadonlySet<string>>> = {
  source: new Set([
    "ig", "instagram", "threads", "facebook", "fb", "youtube", "kakao", "kakaotalk", "band",
    "naver", "google", "daum", "bing", "tistory", "blog", "byeolttong", "byeolmom",
    "chatgpt.com", "chatgpt", "openai", "perplexity", "perplexity.ai", "gemini", "copilot", "claude", "claude.ai",
    "push", "email", "newsletter", "umbba", "umbba_radar", "umbba_radar_ig",
  ]),
  medium: new Set([
    "bio", "dm", "story", "reels", "post", "comment", "social", "referral", "blog", "cafe",
    "cpc", "paid", "display", "email", "push", "organic", "share", "instagram", "link",
  ]),
  campaign: new Set(["guide", "issue", "umbba_radar"]),
};

/** utm 원문 → 허용 값 또는 "other". 원문은 어떤 경우에도 돌려주지 않는다. */
export function utmClass(kind: "source" | "medium" | "campaign", raw: string): string {
  const v = raw.trim().toLowerCase();
  return UTM_ALLOW[kind].has(v) ? v : UTM_OTHER;
}

/** referrer → 호스트(소문자) 또는 "" (없음·파싱 불가). 경로·쿼리는 버린다. */
export function refHost(referrer: string): string {
  if (!referrer) return "";
  try {
    return new URL(referrer).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** 첫 경로 → 랜딩 종류(고정 값만). guideSlugs = 가이드 카탈로그 slug. */
export function landKind(pathname: string, guideSlugs: ReadonlySet<string> = new Set()): string {
  let p = pathname || "/";
  if (p.length > 1 && p.endsWith("/")) p = p.replace(/\/+$/, "") || "/";
  if (p === "/post" || p.startsWith("/post/")) return "/post";
  if (p.startsWith("/guide/")) {
    const slug = p.slice("/guide/".length);
    return guideSlugs.has(slug) ? "/guide/" + slug : GUIDE_OTHER;
  }
  return LAND_PATHS.has(p) ? p : LAND_OTHER;
}

/**
 * 첫 방문 속성. 우리 도메인에서 넘어온 세션(새 탭 등)이면 null — 첫 방문이 아니다.
 * @param referrer document.referrer
 * @param href     location.href (첫 페이지)
 * @param selfHost location.hostname (프리뷰·localhost 도 '우리 도메인'으로)
 * @param guideSlugs 가이드 카탈로그 slug — 여기 없는 /guide/* 는 "/guide/other"
 */
export function computeFirstTouch(
  referrer: string,
  href: string,
  selfHost = "",
  guideSlugs: ReadonlySet<string> = new Set()
): FirstTouch | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const host = refHost(referrer);
  const self = (selfHost || url.hostname).toLowerCase();
  if (host && (host === self || OUR_HOSTS.includes(host))) return null;

  const ft: FirstTouch = { ft_land: landKind(url.pathname, guideSlugs) };
  if (host && host !== TWA_HOST && !AUTH_HOST_RE.test(host)) ft.ft_ref = cut(host);

  const utm: NonNullable<FirstTouch["ft_utm"]> = {};
  for (const k of ["source", "medium", "campaign"] as const) {
    const v = url.searchParams.get("utm_" + k);
    if (v) utm[k] = utmClass(k, v);
  }
  if (Object.keys(utm).length) ft.ft_utm = utm;
  return ft;
}

/**
 * 세션 상태 — 세션 첫 호출에만 FirstTouch 를 돌려주고 이후엔 {}.
 * store: sessionStorage 비슷한 것(막히면 null → 이 페이지 메모리로만 1회).
 * snapshot: 모듈 로드 때(첫 페이지) 찍어 둔 값 — 첫 track 이 클라이언트 이동 뒤에 나도 랜딩은 첫 페이지.
 */
export const FT_KEY = "umbba-radar:ft";

export interface MiniStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

export function makeFirstTouchSession(store: MiniStore | null) {
  let memState: string | null = null; // storage 가 막혔을 때
  const get = () => {
    if (store) {
      try {
        return store.getItem(FT_KEY);
      } catch {
        /* fallthrough */
      }
    }
    return memState;
  };
  const set = (v: string) => {
    memState = v;
    if (store) {
      try {
        store.setItem(FT_KEY, v);
      } catch {
        /* 메모리만 */
      }
    }
  };
  return {
    /** 세션에 아직 아무것도 없을 때만 스냅샷 저장("p:"+JSON = 대기, "0" = 붙일 것 없음, "1" = 보냄) */
    snapshot(ft: FirstTouch | null) {
      if (get() !== null) return;
      set(ft ? "p:" + JSON.stringify(ft) : "0");
    },
    /** track 이 부를 때: 대기 중이면 그 값을 돌려주고 "1"로. 그 밖엔 {} */
    take(fallback: () => FirstTouch | null): Partial<FirstTouch> {
      let s = get();
      if (s === null) {
        const ft = fallback(); // 스냅샷이 없었던 경우(모듈 로드 전 storage 막힘 등)
        s = ft ? "p:" + JSON.stringify(ft) : "0";
      }
      if (!s.startsWith("p:")) {
        if (get() === null) set(s);
        return {};
      }
      set("1");
      try {
        return JSON.parse(s.slice(2)) as FirstTouch;
      } catch {
        return {};
      }
    },
    /** 이번 이벤트에 못 실었을 때(2KB 초과) 다음 이벤트로 넘긴다 */
    requeue(ft: Partial<FirstTouch>) {
      if (ft && ft.ft_land) set("p:" + JSON.stringify(ft));
    },
  };
}
