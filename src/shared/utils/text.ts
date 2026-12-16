// ============================================
// 문자열 자르기 — 이모지 등 4바이트 문자를 반쪽으로 자르지 않는다.
// String.slice는 UTF-16 단위라 이모지(서로게이트 쌍) 중간에서 잘리면
// 짝 잃은 서로게이트가 남고, JSON-LD에 들어가면 서치콘솔이
// "잘린 유니코드 문자 / 파싱할 수 없는 구조화된 데이터"로 잡는다.
// ============================================

const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** 짝 잃은 서로게이트 제거 (원본 데이터에 이미 깨진 문자가 있는 경우 대비) */
export function stripLoneSurrogates(s: string): string {
  return s.replace(LONE_SURROGATE, "");
}

/** 코드포인트 기준으로 최대 max자까지 자른다. */
export function truncateChars(s: string | null | undefined, max: number): string {
  if (!s) return "";
  const clean = stripLoneSurrogates(s);
  const chars = Array.from(clean);
  return chars.length <= max ? clean : chars.slice(0, max).join("");
}
