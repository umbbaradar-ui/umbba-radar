// ============================================
// 푸시 알림 열림 측정 — 순수 함수 (C598, 패치 0014)
//
// 다이제스트 알림(digest.ts)의 이동 url 뒤에 짧은 꼬리 `pk=<종류>-<건수>` 를 붙이고,
// 알림을 눌러 들어온 첫 화면에서 그 꼬리를 읽어 `push_open` 1행을 보낸 뒤
// history.replaceState 로 꼬리만 지운다(새로고침·뒤로가기 재기록 0, 화면 변화 0).
//
//   종류(pk)  mc = 낮 12시 내 아이 맞춤      (/notifications)
//             mn = 낮 12시 새 혜택(자녀 미등록) (/)
//             e1 = 저녁 8시 내일 마감 1건    (/post/{id})
//             em = 저녁 8시 내일 마감 여러 건 (/my)
//   push_open properties: { pk, to: <도착 경로 1단계>, n: <알림 건수> }
//   글 id·user id·검색어는 보내지 않는다(to 는 'post' 같은 고정 단어).
// 이 파일은 import 가 없다 — 시험(검증-0014/test_push_open.mjs)이 typescript 로 바로 변환해 쓴다.
// ============================================

export const PUSH_OPEN_EVENT = "push_open";
export const PUSH_TAIL_PARAM = "pk";
export const PUSH_KINDS = ["mc", "mn", "e1", "em"] as const;
export type PushKind = (typeof PUSH_KINDS)[number];
export const PUSH_N_MAX = 999;

const TAIL_RE = /^(mc|mn|e1|em)-(\d{1,3})$/;

function clampN(n: number): number {
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.floor(n), PUSH_N_MAX);
}

/** 알림 url 에 꼬리를 붙인다. 기존 경로·쿼리·해시는 그대로. */
export function withPushTail(url: string, pk: PushKind, n: number): string {
  const tail = `${PUSH_TAIL_PARAM}=${pk}-${clampN(n)}`;
  const hashAt = url.indexOf("#");
  const base = hashAt >= 0 ? url.slice(0, hashAt) : url;
  const hash = hashAt >= 0 ? url.slice(hashAt) : "";
  return base + (base.includes("?") ? "&" : "?") + tail + hash;
}

/** 경로 1단계: "/"→home, "/post/x"→post, "/my"→my. 규칙 밖이면 other */
export function pushPathHead(pathname: string): string {
  const seg = (pathname || "/").split("/").filter(Boolean)[0] ?? "";
  if (seg === "") return "home";
  return /^[a-z0-9_-]{1,32}$/.test(seg) ? seg : "other";
}

export interface PushOpenProps {
  pk: PushKind;
  to: string;
  n: number;
}

/**
 * 현재 주소 → { props, cleanUrl } 또는 null(꼬리 없음·형식 밖 = 기록 0, 주소도 그대로).
 * cleanUrl = 꼬리만 뺀 경로+쿼리+해시(같은 origin 상대 주소).
 */
export function parsePushOpen(href: string): { props: PushOpenProps; cleanUrl: string } | null {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  const vals = url.searchParams.getAll(PUSH_TAIL_PARAM);
  if (vals.length !== 1) return null;
  const m = TAIL_RE.exec(vals[0]);
  if (!m) return null;
  url.searchParams.delete(PUSH_TAIL_PARAM);
  const qs = url.searchParams.toString();
  return {
    props: { pk: m[1] as PushKind, to: pushPathHead(url.pathname), n: clampN(Number(m[2])) },
    cleanUrl: url.pathname + (qs ? `?${qs}` : "") + url.hash,
  };
}

/**
 * 브라우저 1회 기록. deps 로 받아 시험 가능(실제는 ServiceWorkerRegister 가 window·track 을 넘긴다).
 * 기록했으면 true. 꼬리를 지운 뒤라 같은 탭 새로고침·뒤로가기·두 번째 effect 실행은 0건.
 */
export function recordPushOpen(deps: {
  href: () => string;
  replace: (cleanUrl: string) => void;
  send: (event: string, props: PushOpenProps) => void;
}): boolean {
  const hit = parsePushOpen(deps.href());
  if (!hit) return false;
  // 지우기를 먼저 — send 가 실패·예외여도 재기록 경로가 없게
  try {
    deps.replace(hit.cleanUrl);
  } catch {
    return false; // 못 지웠으면 보내지 않는다(새로고침마다 중복될 수 있어서)
  }
  deps.send(PUSH_OPEN_EVENT, hit.props);
  return true;
}
