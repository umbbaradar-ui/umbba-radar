// ============================================
// nav_click — 하단 탭·'메뉴'(/more) 바로가기 클릭 이벤트 (C576, 0013)
//   12/3 개편 뒤 탭·메뉴 칸 이용을 URL(/my?tab=·/explore?type=)로만 추정하던 것을 클릭 자체로 센다.
//   화면·동작 변화 0 — 호출부는 onClick/onClickCapture 에서 track("nav_click", …)만 부른다.
//   import 없는 데이터 + 순수 함수(단위 시험용). 개인정보 0: 경로 1단계·고정 key 만 보낸다.
//
//   탭  : { kind:"tab",  to:"home|explore|my|more", from:<현재 경로 1단계>, re:<같은 탭 재클릭> }
//   타일: { kind:"tile", to:<NAV_TILES key>, sec:<구역>, pos:<구역 안 순서 1~> }
// ============================================

export const NAV_CLICK_EVENT = "nav_click";

export type NavTab = "home" | "explore" | "my" | "more";
export const NAV_TABS: readonly NavTab[] = ["home", "explore", "my", "more"];

/** /more 화면의 누를 수 있는 칸 전부 — 화면 위→아래 순서. data-nav-tile 값 = key */
export const NAV_TILES = [
  // 1. 내 카드(로그인: 아이 정보 / 비로그인: 로그인하기)
  { key: "me_child", sec: "me", pos: 1 },
  { key: "me_login", sec: "me", pos: 1 },
  // 2. 내 현황 3칸
  { key: "stat_interested", sec: "stat", pos: 1 },
  { key: "stat_applied", sec: "stat", pos: 2 },
  { key: "stat_soon", sec: "stat", pos: 3 },
  // 3. 바로가기 8칸
  { key: "giveaway", sec: "quick", pos: 1 },
  { key: "experience", sec: "quick", pos: 2 },
  { key: "supporters", sec: "quick", pos: 3 },
  { key: "kids_model", sec: "quick", pos: 4 },
  { key: "notifications", sec: "quick", pos: 5 },
  { key: "archive", sec: "quick", pos: 6 },
  { key: "install", sec: "quick", pos: 7 },
  { key: "tutorial", sec: "quick", pos: 8 },
  // 4. 이벤트 제보
  { key: "submit", sec: "submit", pos: 1 },
  // 5. 설정
  { key: "push_settings", sec: "settings", pos: 1 },
  { key: "child_edit", sec: "settings", pos: 2 },
  // 6. 맨 아래 작은 글씨 줄
  { key: "business", sec: "footer", pos: 1 },
  { key: "partners", sec: "footer", pos: 2 },
  { key: "terms", sec: "footer", pos: 3 },
  { key: "privacy", sec: "footer", pos: 4 },
  { key: "logout", sec: "footer", pos: 5 },
  { key: "login", sec: "footer", pos: 5 },
] as const;

export type NavTileKey = (typeof NAV_TILES)[number]["key"];

// Map — "toString" 같은 프로토타입 키가 걸리지 않게
const TILE_BY_KEY = new Map<string, (typeof NAV_TILES)[number]>(NAV_TILES.map((t) => [t.key, t]));

/** 현재 경로의 1단계만 — "/"→home, "/post/abc"→post. 소문자·숫자·_·- 32자 밖이면 other */
export function pathHead(pathname: string | null | undefined): string {
  const p = (pathname ?? "").split(/[?#]/)[0];
  const seg = p.split("/").filter(Boolean)[0] ?? "";
  if (seg === "") return "home";
  const s = seg.toLowerCase();
  return /^[a-z0-9_-]{1,32}$/.test(s) ? s : "other";
}

/** 하단 탭 클릭 payload. re = 이미 그 탭 화면에서 같은 탭을 다시 누름 */
export function navTabProps(
  to: NavTab,
  pathname: string | null | undefined,
  active: boolean,
): { kind: "tab"; to: NavTab; from: string; re: boolean } {
  return { kind: "tab", to, from: pathHead(pathname), re: active };
}

/** /more 칸 클릭 payload. 모르는 key 면 null(보내지 않음) */
export function navTileProps(
  key: string | null | undefined,
): { kind: "tile"; to: NavTileKey; sec: string; pos: number } | null {
  if (!key) return null;
  const t = TILE_BY_KEY.get(key);
  if (!t) return null;
  return { kind: "tile", to: t.key, sec: t.sec, pos: t.pos };
}
