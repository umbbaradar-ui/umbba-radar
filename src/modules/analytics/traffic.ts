// ============================================
// 내부·봇 트래픽 표식 (C360) — 판정 숫자(제휴카드 노출·클릭·/go 클릭)에서 우리 쪽 방문을 빼기 위한 규칙
// 행은 버리지 않는다. properties.internal / properties.bot 만 붙이고, 집계 SQL·weekly_report가 뺀다.
// 규칙 문자열 정본: work 저장소 기준선-C252/params.json (bot_ua_re · internal_referer_re) — 시험이 일치를 검사한다.
// ============================================

/** 자동화·크롤러 UA (대소문자 무시). 실제 브라우저 UA에는 없는 토큰만 쓴다. */
export const BOT_UA_RE =
  "(bot/|bot\\)|googlebot|bingbot|yeti/|daumoa|crawler|spider|slurp|headlesschrome|playwright|puppeteer|lighthouse|python-|curl/|wget/|go-http-client|node-fetch|axios/|facebookexternalhit|meta-externalagent)";

/** 우리 도구(live_check·after_deploy·preview_check 등)가 UA 끝에 붙이는 꼬리표. */
export const INTERNAL_UA_RE = "umbbainternal/";

/** 로컬·프리뷰 서버에서 난 이벤트, 또는 ?_int=1 로 연 페이지. */
export const INTERNAL_REFERER_RE =
  "^https?://(localhost|127\\.0\\.0\\.1|0\\.0\\.0\\.0|\\[::1\\]|[^/]*\\.vercel\\.app)(:[0-9]+)?(/|$)|[?&]_int=1(&|#|$)";

const botUa = new RegExp(BOT_UA_RE, "i");
const internalUa = new RegExp(INTERNAL_UA_RE, "i");
const internalReferer = new RegExp(INTERNAL_REFERER_RE, "i");

export interface TrafficFlags {
  internal?: true;
  bot?: string;
}

/** /api/track 요청 헤더로 판정. 해당 없으면 빈 객체(→ properties 변화 0). */
export function trafficFlags(userAgent: string | null, referer: string | null): TrafficFlags {
  const ua = userAgent ?? "";
  const ref = referer ?? "";
  const flags: TrafficFlags = {};
  if (internalUa.test(ua) || internalReferer.test(ref)) flags.internal = true;
  if (botUa.test(ua)) flags.bot = "ua";
  return flags;
}
