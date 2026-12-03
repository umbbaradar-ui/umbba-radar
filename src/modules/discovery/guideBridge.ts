// ============================================
// 탐색 검색어 → 준비 체크리스트 가이드 '다리' 1줄 (C546 · 패치 0012)
//
// 정본 기획: work 30-umbba/엄빠레이더/수익화/패치-유입/README-0012.md
// 근거 숫자: R-20261130-7(11/9~29 신규 870명 중 PC 481명, 첫 랜딩 /explore 231)
//   output.txt 76행 Windows q 상위 = 매트 24·아동복 18·카시트 17·아기옷 16
//   output.txt 78행 Linux   q 상위 = 매트 54·이유식 12·가습기 11·놀이방 10
//   (iPhone 매트 2·가습기 1·트라이크 1 / Android 토비앤몰리 1)
//
// 규칙
// - 데이터(BRIDGE_ROWS) + 순수 함수만. import 없음 → 클라이언트·시험 어디서나 쓴다.
// - 검색어 품목을 그 가이드 원고가 실제로 다루는 경우만 넣는다(근거 = 원고 줄 번호, 아래 표 주석).
//   맞는 편이 없으면 넣지 않는다(억지 연결 금지). 빈 칸은 BRIDGE_UNMAPPED 에 이유와 함께 남긴다.
// - kind "prep"  = 제휴(체크리스트) 카드가 붙은 편(affiliate.ts 4편)으로만 보낸다.
// - kind "safety"= 안전 품목(카시트·아기침대·매트리스 등). 카드 편으로 보내지 않고
//   '안전 기준 안내'가 있는 편(SAFETY_GUIDE_SLUGS)으로만 보낸다. 그런 편이 없으면 생략.
//   (C225 가이드 전수표의 안전 품목 정의 그대로: 아기 몸을 받치는 것 + 먹는 것·의약품)
// - 결과 카드 목록·순서는 건드리지 않는다. 이 파일은 '위에 1줄'만 정한다.
// - 배포 안 된 slug 는 숨긴다(/go hub.ts 의 '미배포 가이드 칸째로 숨김'과 같은 방식) —
//   호출하는 쪽이 라이브 slug 집합(GUIDE_CATALOG)을 넘긴다.
// ============================================

export type BridgeKind = "prep" | "safety";

export interface BridgeRow {
  /** 정규화된 검색어(normBridgeQuery 결과와 같은 모양: 소문자·NFKC·공백 없음) */
  keys: string[];
  slug: string;
  kind: BridgeKind;
  /** 줄 왼쪽 짧은 설명(원고에 있는 말만) */
  lead: string;
  /** 줄 오른쪽 행동 문구 */
  cta: string;
}

/** 제휴(체크리스트) 카드가 붙은 편 — affiliate.ts AFFILIATES 와 같은 4편 */
export const PREP_CARD_SLUGS: readonly string[] = [
  "birth-prep-list",
  "before-birth-todo",
  "weaning-start",
  "daycare-entry-prep",
];

/** 안전 기준(법령·인증·수칙)을 안내하는 편 — 카드 없음, 광고 없음 */
export const SAFETY_GUIDE_SLUGS: readonly string[] = ["car-seat-law", "safe-sleep"];

/**
 * 안전 품목 낱말 — 이 낱말이 든 검색어는 prep(카드 편)으로 보내지 않는다.
 * C225 가이드-전수표 '안전 품목' 정의: 카시트·아기침대·매트리스·아기띠·유아용 의자 + 분유·의약품·영양제·먹는 것.
 */
export const SAFETY_WORDS: readonly string[] = [
  "카시트",
  "침대",
  "매트리스",
  "아기띠",
  "의자",
  "범퍼",
  "분유",
  "영양제",
  "철분제",
  "해열제",
  "체온계",
];

const CTA_PREP = "이 준비물 체크리스트 보기 →";

// 근거 줄 번호 = work 30-umbba/엄빠레이더/개발/시기가이드/원고/{slug}.md (12/3 기준, origin/main d0458d8 content 와 같은 원고)
export const BRIDGE_ROWS: readonly BridgeRow[] = [
  {
    // birth-prep-list.md 31~34행 표 '옷'(배냇저고리·속내의·속싸개·겉싸개·손싸개·발싸개),
    // 76~77행 FAQ '신생아 옷은 몇 벌 준비하나요?'(배냇저고리 3~4개·속내의 2~3개·속싸개 2개)
    // 관측: '아기옷' Windows 16 (output.txt 76행)
    // + 7행 근거검색어 '출산 준비물 체크 리스트'·'신생아 준비물 리스트'
    keys: [
      "아기옷",
      "신생아옷",
      "배냇저고리",
      "속싸개",
      "겉싸개",
      "속내의",
      "출산준비물",
      "출산준비물리스트",
      "출산준비물체크리스트",
      "신생아준비물",
    ],
    slug: "birth-prep-list",
    kind: "prep",
    lead: "신생아 옷·출산준비물 몇 개?",
    cta: CTA_PREP,
  },
  {
    // before-birth-todo.md 7행 근거검색어 '막달 준비물'·'출산가방 준비물', 37·52행 '입원 준비물 챙기기',
    // 74~75행 FAQ '막달 준비물, 출산가방에는 무엇을 챙기나요?'(산모 내의·양말·수유브라·수건·담요·배냇저고리·속싸개)
    keys: ["출산가방", "출산가방준비물", "입원준비물", "막달준비물"],
    slug: "before-birth-todo",
    kind: "prep",
    lead: "출산가방(입원 준비물)",
    cta: CTA_PREP,
  },
  {
    // weaning-start.md 7행 근거검색어 '이유식 시작 준비물'·'이유식 준비물',
    // 80~81행 FAQ '이유식 시작 준비물은 무엇인가요?'(숟가락·의자·컵)
    // 관측: '이유식' Linux 12 (output.txt 78행)
    // '이유식 의자'는 안전 품목(유아용 의자)이라 넣지 않는다 — SAFETY_WORDS '의자'.
    keys: ["이유식", "이유식준비물", "이유식시작", "이유식시작준비물", "이유식숟가락"],
    slug: "weaning-start",
    kind: "prep",
    lead: "이유식 시작 준비물",
    cta: CTA_PREP,
  },
  {
    // daycare-entry-prep.md 7행 근거검색어 '어린이집 입소 준비물', 59행 '이름표·여벌옷',
    // 71~72행 FAQ '어린이집 입소 준비물 리스트는 어디서 봐요?' (관측 상위어 아님 — 시즌 1·2월 대비)
    keys: ["어린이집준비물", "어린이집입소준비물", "어린이집입소"],
    slug: "daycare-entry-prep",
    kind: "prep",
    lead: "어린이집 입소 준비물",
    cta: CTA_PREP,
  },
  {
    // 안전 품목 → car-seat-law.md 13행 '카시트는 어린이제품 안전인증을 받은 제품이어야',
    // 30행 표 '카시트 조건 | 안전인증 제품', 46행 시행규칙 제30조, 51행 체크 '안전인증을 받은 제품인지'
    // 관측: '카시트' Windows 17 (output.txt 76행). 카드 편(birth-prep-list·before-birth-todo)으로는 보내지 않는다.
    // + 6행 근거검색어 '카시트 의무 나이'·'아기 카시트 의무'
    keys: ["카시트", "카시트의무", "카시트의무나이", "유아카시트", "카시트나이"],
    slug: "car-seat-law",
    kind: "safety",
    lead: "카시트 의무 나이·안전인증",
    cta: "기준 보기 →",
  },
  {
    // 안전 품목 → safe-sleep.md 32행 '폭신한 요·매트리스… 두지 않아요', 52행 특수 매트리스,
    // 58행 아기침대 바 간격·매트리스 틈 기준 연결. 관측 상위어는 아니고 '매트' 검색 중 잠자리 매트리스 의도 대비.
    // 놀이매트·롤매트('매트' 자체)는 이 편이 다루지 않아 넣지 않는다(BRIDGE_UNMAPPED).
    keys: ["매트리스", "아기매트리스", "아기침대", "아기침대매트리스"],
    slug: "safe-sleep",
    kind: "safety",
    lead: "아기 잠자리·매트리스",
    cta: "안전수면 수칙 보기 →",
  },
];

/** 관측 상위 검색어 중 맞는 가이드가 없어 비운 칸(결과 문서·시험용) */
export const BRIDGE_UNMAPPED: Readonly<Record<string, string>> = {
  매트: "관측 1위(Windows 24·Linux 54·iPhone 2). 탐색 결과는 놀이·롤매트·식탁매트 — 놀이매트를 다루는 가이드 없음(birth-prep-list·safe-sleep 은 침대 매트리스만)",
  아동복: "Windows 18. 걸음마 이후 아동 의류 — birth-prep-list 는 신생아 옷만 다룸",
  가습기: "Linux 11·iPhone 1. 다루는 가이드 없음(안전 민감 품목이기도 함)",
  놀이방: "Linux 10. 놀이방매트 의도로 보임(탐색 결과 롤매트·놀이매트) — 다루는 가이드 없음",
  트라이크: "iPhone 1. 다루는 가이드 없음",
  토비앤몰리: "Android 1. 브랜드명",
};

/** 검색어 정규화: NFKC → 소문자 → 공백 전부 제거 */
export function normBridgeQuery(q: string): string {
  return q.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}

/** 앞에 붙는 말 — 떼고 한 번 더 찾는다 ('아기 카시트' → '카시트') */
const STRIP_PREFIXES = ["신생아", "아기"];

const INDEX: ReadonlyMap<string, BridgeRow> = (() => {
  const m = new Map<string, BridgeRow>();
  for (const r of BRIDGE_ROWS) for (const k of r.keys) m.set(k, r);
  return m;
})();

export function hasSafetyWord(qNorm: string): boolean {
  return SAFETY_WORDS.some((w) => qNorm.includes(w));
}

export interface BridgeHit {
  qNorm: string;
  slug: string;
  kind: BridgeKind;
  lead: string;
  cta: string;
  href: string;
}

/**
 * 켜짐 방식. 2026-12-01 은재 결정(GUIDE_UI_ENTRY_HIDDEN=true: 앱 화면의 가이드 진입을 가림)과 부딪치지 않게
 * 기본값은 "follow_hidden" — 그 플래그가 true 인 동안은 다리도 안 보인다(패치를 넣어도 화면 변화 0).
 * 은재가 '검색 다리만은 켠다'고 정하면 "on" 한 단어만 바꾼다. "off" = 완전히 끔(실패선 도달 시 제거 대신).
 */
export type BridgeMode = "follow_hidden" | "on" | "off";
export const EXPLORE_BRIDGE_MODE: BridgeMode = "follow_hidden";

export function isBridgeEnabled(mode: BridgeMode, guideUiHidden: boolean): boolean {
  if (mode === "off") return false;
  if (mode === "on") return true;
  return !guideUiHidden;
}

/** 다리 링크에 붙는 내부 표식 — 도착 편의 aff_impression·aff_click 행 referer 로 다리발을 가른다 */
export const BRIDGE_FROM = "explore";

/**
 * 검색어 → 다리 1줄. 없으면 null.
 * @param liveSlugs 지금 배포된 가이드 slug 집합(GUIDE_CATALOG). 없는 slug 는 숨긴다.
 */
export function resolveGuideBridge(
  q: string,
  liveSlugs: ReadonlySet<string>
): BridgeHit | null {
  const qNorm = normBridgeQuery(q);
  if (qNorm.length < 2 || qNorm.length > 30) return null;
  let row = INDEX.get(qNorm) ?? null;
  if (!row) {
    for (const p of STRIP_PREFIXES) {
      if (qNorm.startsWith(p) && qNorm.length - p.length >= 2) {
        row = INDEX.get(qNorm.slice(p.length)) ?? null;
        if (row) break;
      }
    }
  }
  if (!row) return null;
  // 안전 규칙(이중 잠금): 안전 낱말이 든 검색어는 카드 편으로 보내지 않는다
  if (row.kind === "prep" && hasSafetyWord(qNorm)) return null;
  if (row.kind === "safety" && !SAFETY_GUIDE_SLUGS.includes(row.slug)) return null;
  if (row.kind === "prep" && !PREP_CARD_SLUGS.includes(row.slug)) return null;
  if (!liveSlugs.has(row.slug)) return null;
  return {
    qNorm,
    slug: row.slug,
    kind: row.kind,
    lead: row.lead,
    cta: row.cta,
    href: `/guide/${row.slug}?from=${BRIDGE_FROM}`,
  };
}

function hasEmoji(s: string): boolean {
  for (const ch of Array.from(s)) {
    const c = ch.codePointAt(0) ?? 0;
    if ((c >= 0x1f300 && c <= 0x1faff) || (c >= 0x2600 && c <= 0x27bf)) return true;
  }
  return false;
}

/** 표 자체 점검(시험용): 잘못 넣은 줄의 설명 목록. 비어 있어야 한다. */
export function validateBridgeRows(rows: readonly BridgeRow[] = BRIDGE_ROWS): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    for (const k of r.keys) {
      if (k !== normBridgeQuery(k)) errs.push(`정규화 안 된 키: ${k}`);
      if (seen.has(k)) errs.push(`중복 키: ${k}`);
      seen.add(k);
      if (r.kind === "prep" && hasSafetyWord(k)) errs.push(`안전 낱말이 카드 편에: ${k} → ${r.slug}`);
      if (k in BRIDGE_UNMAPPED) errs.push(`빈 칸으로 정한 말이 매핑됨: ${k}`);
    }
    if (r.kind === "prep" && !PREP_CARD_SLUGS.includes(r.slug)) errs.push(`카드 없는 편: ${r.slug}`);
    if (r.kind === "safety" && !SAFETY_GUIDE_SLUGS.includes(r.slug)) errs.push(`안전 기준 편 아님: ${r.slug}`);
    if (hasEmoji(r.lead + r.cta)) errs.push(`이모지: ${r.slug}`);
  }
  return errs;
}
