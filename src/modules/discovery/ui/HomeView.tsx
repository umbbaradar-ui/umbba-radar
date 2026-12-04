"use client";

// ============================================
// HomeView — 홈 (마이레이더 존 + 엄빠레이더 추천 존)
// 2026-07 홈 개편: 단일 그리드+필터 4행 → 2존 섹션형 홈.
// 전체 그리드·검색·필터는 /explore 로 분리.
//
// 구조 (위→아래) — 2026-12-03 디자인 개편(시안-1):
//   1. 오늘의 레이더 브리핑 — 큰 분홍 카드(날짜 줄 + 큰 숫자 + 칩 + 곰 전신)
//   [검색바(→/explore)] [0. 시기 허브(둥근 흰 카드 + 3D 아이콘)] [AdSlot top_banner]
//   2. 마감 레이더('오늘 밤 마감') — 한 카드 안 목록. 관심→내 아이→전체 3단 폴백 + "더보기"
//   5. 추천 픽('곰이 고른 추천') — 시안대로 마감 레이더 바로 아래로 올림
//   이하 기존 순서 유지: 3. 키워드 → 4. 우리 아이 시기 → 6. 마감미정 → 6-2. 리빙 → 7. 허브 → 8. CTA
//   (예전 존 머리 '마이레이더'·'엄빠레이더 추천' 줄은 시안에 없어 뺐다. 섹션은 그대로)
//
//   5. 추천 픽 상세 — 앞 2장 육아(마감 명확·선발형·지정 상품만, 댓글/퀴즈/랜덤/소문내기 제외,
//                 기저귀·유모차·분유·젖병·장난감 품목 우선, 최신순)
//                 + 뒤 2장 리빙(가구·가전·이불·매트리스·카페트만, 최신 아니어도 됨). pinned_until 은 버킷 안 최우선
//     6. 마감미정 혜택 — deadline NULL 전용 선반 (0건이면 숨김)
//     6-2. 리빙 — topic=living 선반, 오늘 마감(D-0) 제외 (2026-09-10 은재: UI 개편 때 리빙 탭이 빠져 복구. 0건이면 숨김)
//     7. 시기별로 둘러보기 — 허브 칩 그리드
//   [전체 탐색 CTA]
//
// 데이터는 현 규모(발행 ≤300건) 전량 1회 로드 + 인메모리 계산.
// 발행 1,000건 도달 시 섹션별 쿼리 분리로 전환할 것.
//
// previewMode 지정 시(/test 미리보기 페이지) 상단에 상태 스위처 노출.
// ============================================

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type {
  ItemCategory,
  Post,
  StageCategory,
  TypeTag,
} from "@/shared/types/post";
import { STAGE_LABELS } from "@/shared/types/post";
import { PostCard } from "@/modules/content/ui/PostCard";
import { GuideHubLink } from "@/modules/guide/ui/GuideStageLinks";
import { GUIDE_UI_ENTRY_HIDDEN } from "@/modules/guide/constants";
import { CardSlot } from "@/modules/analytics/ui/CardSlot";
import { AdSlot } from "@/modules/advertising/ui/AdSlot";
import { VISITED_LIST_KEY } from "@/modules/content/ui/BackToListLink";
import { calcDDay } from "@/shared/utils/dday";
import { BearFace } from "@/shared/ui/Logo";
import {
  BearPoseImage,
  Icon3D,
  STAGE_ICON3D,
  type Icon3DName,
} from "@/shared/ui/Icon3D";
import { track } from "@/modules/analytics/service";
import {
  listUserPostStatuses,
  subscribe,
  type UserPostStatusValue,
} from "@/modules/personalization/service";

interface Props {
  posts: Post[];
  loggedIn: boolean;
  hasChildren: boolean;
  myChildStages: StageCategory[];
  /** 출산 예정일 기준 임신 32주~예정일 전날인 자녀가 있음 → 출산 준비물 체크리스트 한 줄 (C219) */
  prepDue?: boolean;
  statusMap: Record<string, UserPostStatusValue>;
  todayStartIso: string;
  /** /test 미리보기 페이지에서만 지정 — 상태 스위처 노출 */
  previewMode?: "real" | "guest" | "member";
}

// ── 키워드 매칭 ────────────────────────────────
// 프리셋 키워드를 실데이터에 실시간 매칭하는 큐레이션 레일.
// (개인 키워드 등록·알림은 user_keywords 마이그레이션과 함께 후속 —
//  그때 matchKeyword를 personalization/keyword-matching.ts 순수함수로 분리해
//  홈·알림·푸시가 공유하도록 승격)

const KEYWORD_WINDOW_DAYS = 14;

const PRESET_KEYWORDS = [
  "유모차",
  "카시트",
  "기저귀",
  "이유식",
  "물티슈",
  "아기띠",
  "장난감",
  // 분유·젖병은 같은 카드가 양쪽에 겹쳐 한 칸으로 합침 (와이프 요청 12/3). '·'로 나눈 말 중 하나만 맞아도 매칭
  "분유·젖병",
  "내복",
];

function normKw(s: string): string {
  return s.toLowerCase().normalize("NFKC").replace(/[\s.·\-_/|,]/g, "");
}

function matchKeyword(post: Post, kw: string): boolean {
  // "분유·젖병"처럼 묶은 칸은 나눈 말 중 하나라도 맞으면 포함(한 카드는 한 번만)
  if (kw.includes("·")) return kw.split("·").some((part) => matchKeyword(post, part));
  const k = normKw(kw);
  if (k.length < 2) return false;
  const strong = [
    post.title,
    post.brand_name ?? "",
    post.search_keywords ?? "",
  ];
  // body 폴백은 2026-08-29 제거 — 캡션 꼬리의 업체 상용구(예: "케이크 흡착식판" 카드
  // 꼬리의 "토끼기저귀" 타제품 나열)가 '기저귀' 레일을 오염시킴. 매칭은 제목·브랜드·
  // 검색키워드만 사용 (search_keywords 품질은 2차 AI 검수가 보정·보증).
  return strong.some((f) => normKw(f).includes(k));
}

// ── 추천 픽 우선 품목 ──────────────────────────
// 육아 2장: 기저귀·유모차·분유·젖병·유아 장난감 (품목 축 기준, 2026-09-12 은재)
const PICK_PARENTING_ITEMS: readonly ItemCategory[] = [
  "diaper_hygiene",
  "gear_outing",
  "feeding",
  "toys_edu",
];

// ── 추천 픽 자격 (2026-10-08 은재) ──────────────
// 육아 2장은 "마감 명확 + 지원 방식 명확 + 지정된 상품"인 카드만.
//   - 댓글·퀴즈·랜덤 증정·소문내기(리그램) 이벤트 제외 → giveaway 태그 제외 + 제목 키워드 차단
//   - 지원 방식 명확 = 체험단·서포터즈·키즈모델 모집(선발형)
//   - 지정 상품 = 품목이 '기타'(랜덤박스·현금성 경품)만인 카드 제외
//   - 마감 명확 = deadline 있음 + 추정(deadline_unknown) 아님
const PICK_APPLY_TAGS: readonly TypeTag[] = ["experience", "supporters", "kids_model"];
const PICK_EXCLUDE_TITLE = /댓글|퀴즈|랜덤|소문내기|공유\s*이벤트|추첨|친구\s*태그/;

function isSpecificProduct(p: Post): boolean {
  const cats = p.item_categories ?? [];
  return cats.length > 0 && cats.some((c) => c !== "etc");
}
function isClearDeadline(p: Post): boolean {
  return Boolean(p.deadline) && !p.deadline_unknown;
}
function isParentingPickEligible(p: Post): boolean {
  if (!isClearDeadline(p) || !isSpecificProduct(p)) return false;
  if (p.type_tags.includes("giveaway")) return false;
  if (!p.type_tags.some((t) => PICK_APPLY_TAGS.includes(t))) return false;
  return !PICK_EXCLUDE_TITLE.test(p.title);
}

// 리빙 2장: 가구·가전·이불·매트리스·카페트 만 (최신 아니어도 됨).
//   품목 침구·가구(bedding_furniture)는 통째로 인정, 리빙·가전(home_living)은 세제·텀블러·디퓨저가
//   섞여 있어 가전 키워드가 있어야 인정. 아래 키워드는 제목·브랜드·검색키워드에서 찾는다.
const LIVING_PICK_KEYWORDS = [
  // 가구
  "가구", "소파", "침대", "테이블", "식탁", "책상", "데스크", "의자", "체어", "서랍", "수납장", "옷장", "협탁", "선반",
  // 이불·매트리스·카페트
  "이불", "차렵", "구스", "토퍼", "매트리스", "카페트", "카펫", "러그",
  // 가전
  "가전", "가습기", "제습기", "청소기", "세탁기", "건조기", "냉장고", "에어프라이어", "공기청정기",
  "식기세척기", "밥솥", "전기포트", "블렌더", "믹서기", "정수기", "인덕션", "전자레인지", "오븐", "토스터",
  "커피머신", "선풍기", "히터", "온풍기", "전기요", "전기매트", "웜매트", "온수매트", "안마", "스피커",
  "티비", "tv", "보풀제거기", "찜기", "쿡플레이트", "음식물처리기", "의류관리기", "다리미",
  "드라이어", "드라이기", "고데기",
];
// 키워드에 걸리지만 가구·가전이 아닌 소모품·소품 (식탁보≠식탁, 가습기 세정제≠가습기, 헤어스타일러≠의류관리기)
const LIVING_PICK_NEGATIVE = /식탁보|세정제|세제|필터|청소포|탈취|헤어스타일러|방향제|디퓨저/;
function livingPickRank(p: Post): 0 | 1 | null {
  const raw = [p.title, p.brand_name ?? "", p.search_keywords ?? ""].join(" ");
  const text = normKw(raw);
  if (!LIVING_PICK_NEGATIVE.test(raw) && LIVING_PICK_KEYWORDS.some((k) => text.includes(normKw(k))))
    return 0;
  if ((p.item_categories ?? []).includes("bedding_furniture")) return 1;
  return null;
}

// ── 시기 허브 아이콘: STAGE_ICON3D(@/shared/ui/Icon3D) ──

// 허브 6칸 = 시기 5 + 리빙 1 (2026-09-12 은재). 전연령 칸을 리빙으로 교체 —
// 리빙은 전부 전연령 단독이고 육아엔 전연령 단독 카드가 없어서 두 집합이 같다(잃는 카드 0).
const HUB_STAGES: StageCategory[] = [
  "pregnancy",
  "newborn",
  "infant",
  "toddler",
  "elementary",
];

export function HomeView({
  posts,
  loggedIn,
  hasChildren,
  myChildStages,
  prepDue = false,
  statusMap: serverStatusMap,
  todayStartIso,
  previewMode,
}: Props) {
  // 체크 상태 — 로그인: 서버 맵, 비로그인: localStorage (기존 그리드와 동일 패턴)
  const [statusMap, setStatusMap] = useState(serverStatusMap);
  const [statusHydrated, setStatusHydrated] = useState(loggedIn);

  useEffect(() => {
    if (loggedIn) {
      setStatusHydrated(true);
      return;
    }
    setStatusMap(listUserPostStatuses());
    setStatusHydrated(true);
    const unsub = subscribe(() => setStatusMap(listUserPostStatuses()));
    return unsub;
  }, [loggedIn]);

  // 상세 "← 목록으로" 뒤로가기 판별용 — 목록(홈)을 거쳐 왔다는 탭 단위 표시
  useEffect(() => {
    try {
      sessionStorage.setItem(VISITED_LIST_KEY, "1");
    } catch {}
  }, []);

  const now = Date.now();
  const windowStartMs = now - KEYWORD_WINDOW_DAYS * 24 * 60 * 60 * 1000;

  // 1. 히어로 스탯 (기존 오늘의 스캔 배너 로직 확장)
  const scan = useMemo(() => {
    const matching = hasChildren
      ? posts.filter(
          (p) =>
            myChildStages.some((s) => p.stage_categories.includes(s)) ||
            p.stage_categories.includes("all_ages")
        )
      : posts;
    return {
      newToday: matching.filter((p) => p.created_at >= todayStartIso).length,
      matchingTotal: matching.length,
      closingToday: matching.filter((p) => {
        if (p.deadline_unknown) return false;
        const d = calcDDay(p.deadline);
        return d !== null && d.days === 0;
      }).length,
    };
  }, [posts, hasChildren, myChildStages, todayStartIso]);

  // 2. 마감 레이더 — ① 내 관심 D-3 → ② 내 아이 시기 D-3 → ③ 전체 D-3
  //    접힌 상태엔 3장(개인화 픽). "더보기"를 누르면 브리핑 칩 "오늘 마감 N건"과 같은
  //    모집단(내 아이 시기 매칭 = scan.matching)의 **오늘 마감(D-0)** 전부를 펼친다.
  //    (2026-09-11: 칩엔 8건인데 섹션엔 3장만 보여 나머지를 못 찾는다는 피드백.
  //     3일 내 전체는 100건이 넘는 날이 있어 홈에 다 펼치지 않고 탐색(마감 임박순)으로 보낸다)
  const [deadlineExpanded, setDeadlineExpanded] = useState(false);
  const deadlineRadar = useMemo(() => {
    const withinD3 = (p: Post, allowUnknown: boolean) => {
      if (p.deadline_unknown && !allowUnknown) return false;
      const d = calcDDay(p.deadline);
      return d !== null && d.days >= 0 && d.days <= 3;
    };
    const byDeadline = (a: Post, b: Post) =>
      (calcDDay(a.deadline)?.days ?? 99) - (calcDDay(b.deadline)?.days ?? 99);

    // 더보기용 목록 — 칩 "오늘 마감 N건"(scan.closingToday)과 정확히 같은 기준(D-0, 추정 제외)
    // 으로 세야 펼쳤을 때 칩의 N장이 그대로 보인다.
    const matchingBase = hasChildren
      ? posts.filter(
          (p) =>
            myChildStages.some((s) => p.stage_categories.includes(s)) ||
            p.stage_categories.includes("all_ages")
        )
      : posts;
    const all = matchingBase
      .filter((p) => !p.deadline_unknown && calcDDay(p.deadline)?.days === 0)
      .sort(byDeadline);

    const interested = statusHydrated
      ? posts
          .filter(
            (p) => statusMap[p.id] === "interested" && withinD3(p, true)
          )
          .sort(byDeadline)
      : [];
    if (interested.length > 0)
      return { items: interested.slice(0, 3), source: "interested" as const, all };

    if (myChildStages.length > 0) {
      const mine = posts
        .filter(
          (p) =>
            withinD3(p, false) &&
            p.stage_categories.some((s) => myChildStages.includes(s))
        )
        .sort(byDeadline);
      if (mine.length > 0)
        return { items: mine.slice(0, 3), source: "my_child" as const, all };
    }

    return { items: all.slice(0, 3), source: "all" as const, all };
  }, [posts, statusMap, statusHydrated, myChildStages, hasChildren]);

  // 펼친 목록 = 접힌 3장(개인화 픽, 관심이면 추정 마감도 포함) + 나머지 오늘 마감 전부
  const deadlineVisible = useMemo(() => {
    if (!deadlineExpanded) return deadlineRadar.items;
    const seen = new Set(deadlineRadar.items.map((p) => p.id));
    return [
      ...deadlineRadar.items,
      ...deadlineRadar.all.filter((p) => !seen.has(p.id)),
    ];
  }, [deadlineExpanded, deadlineRadar]);
  const deadlineHidden = useMemo(() => {
    const seen = new Set(deadlineRadar.items.map((p) => p.id));
    return deadlineRadar.all.filter((p) => !seen.has(p.id)).length;
  }, [deadlineRadar]);

  const interestedCount = useMemo(
    () =>
      statusHydrated
        ? Object.values(statusMap).filter((v) => v === "interested").length
        : 0,
    [statusMap, statusHydrated]
  );

  // 3. 키워드 레일 — 프리셋을 최근 14일 카드에 실시간 매칭
  const keywordData = useMemo(() => {
    const recent = posts.filter(
      (p) => new Date(p.created_at).getTime() >= windowStartMs
    );
    const entries = PRESET_KEYWORDS.map((kw) => ({
      kw,
      matches: recent
        .filter((p) => matchKeyword(p, kw))
        .sort((a, b) => b.created_at.localeCompare(a.created_at)),
    }))
      .filter((e) => e.matches.length > 0)
      .sort((a, b) => b.matches.length - a.matches.length)
      .slice(0, 6);
    const total = new Set(entries.flatMap((e) => e.matches.map((m) => m.id)))
      .size;
    return { entries, total };
  }, [posts, windowStartMs]);

  const [selectedKw, setSelectedKw] = useState<string | null>(null);
  const activeKwEntry =
    keywordData.entries.find((e) => e.kw === selectedKw) ??
    keywordData.entries[0];

  // 홈 내 카드 dedup — 위 섹션 우선. 마감 레이더만 중복 허용(놓침 방지 > 중복 회피)
  const usedIds = useMemo(() => {
    const s = new Set<string>();
    for (const e of keywordData.entries) {
      for (const m of e.matches.slice(0, 8)) s.add(m.id);
    }
    return s;
  }, [keywordData]);

  // 4. 우리 아이 시기 신규 — 14일, all_ages 제외(진짜 맞춤만), 최대 8장
  const myChildNew = useMemo(() => {
    if (myChildStages.length === 0) return [];
    return posts
      .filter(
        (p) =>
          new Date(p.created_at).getTime() >= windowStartMs &&
          !usedIds.has(p.id) &&
          p.stage_categories.some(
            (s) => s !== "all_ages" && myChildStages.includes(s)
          )
      )
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 8);
  }, [posts, myChildStages, usedIds, windowStartMs]);

  // 비로그인 티저용 — 카드 최다 시기 자동 선정 + 실카드 2장
  const guestStageTeaser = useMemo(() => {
    if (hasChildren) return null;
    const counts = new Map<StageCategory, number>();
    for (const p of posts) {
      for (const s of p.stage_categories) {
        if (s === "all_ages") continue;
        counts.set(s, (counts.get(s) ?? 0) + 1);
      }
    }
    let best: StageCategory | null = null;
    let bestN = 0;
    for (const [s, n] of counts) {
      if (n > bestN) {
        best = s;
        bestN = n;
      }
    }
    if (!best) return null;
    const cards = posts
      .filter((p) => p.stage_categories.includes(best))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 2);
    return { stage: best, cards };
  }, [posts, hasChildren]);

  const usedIds2 = useMemo(() => {
    const s = new Set(usedIds);
    for (const p of myChildNew) s.add(p.id);
    if (guestStageTeaser) for (const p of guestStageTeaser.cards) s.add(p.id);
    return s;
  }, [usedIds, myChildNew, guestStageTeaser]);

  // 5. 추천 픽 — 앞 2장 육아 + 뒤 2장 리빙 (2026-09-12 은재, 자격 강화 2026-10-08 은재)
  //    육아: isParentingPickEligible(마감 명확·선발형·지정 상품, 댓글/퀴즈/랜덤/소문내기 제외) 통과분만.
  //          기저귀·유모차·분유·젖병·장난감 품목(PICK_PARENTING_ITEMS) 우선, 등록일 최신순.
  //    리빙: 가구·가전·이불·매트리스·카페트(livingPickRank)만 — 최신이 아니어도 됨. 키워드 직격 > 침구·가구 품목.
  //    각 버킷 안에서 pinned_until(🐻 PICK) → 우선 품목 → 마감 여유(D-4+) → 최신 순.
  //    한쪽이 2장을 못 채우면 다른 쪽(같은 자격 기준)이 채운다. 둘 다 모자라면 4장 미만.
  const radarPick = useMemo(() => {
    const nowIso = new Date(now).toISOString();
    const isPinned = (p: Post) => Boolean(p.pinned_until && p.pinned_until >= nowIso);
    const order = (a: { p: Post; r: readonly number[] }, b: { p: Post; r: readonly number[] }) =>
      a.r[0] - b.r[0] ||
      a.r[1] - b.r[1] ||
      a.r[2] - b.r[2] ||
      b.p.created_at.localeCompare(a.p.created_at);
    const slack = (p: Post) => {
      const d = calcDDay(p.deadline);
      return d === null || d.days >= 4 ? 0 : 1;
    };

    const parenting = posts
      .filter((p) => p.topic === "parenting" && !usedIds2.has(p.id) && isParentingPickEligible(p))
      .map((p) => ({
        p,
        r: [
          isPinned(p) ? 0 : 1,
          (p.item_categories ?? []).some((c) => PICK_PARENTING_ITEMS.includes(c)) ? 0 : 1,
          slack(p),
        ] as const,
      }))
      .sort(order)
      .map((x) => x.p);

    const living = posts
      .filter((p) => p.topic === "living" && !usedIds2.has(p.id))
      .map((p) => ({ p, lr: livingPickRank(p) }))
      .filter((x): x is { p: Post; lr: 0 | 1 } => x.lr !== null)
      .map(({ p, lr }) => ({ p, r: [isPinned(p) ? 0 : 1, lr, slack(p)] as const }))
      .sort(order)
      .map((x) => x.p);

    const front = parenting.slice(0, 2);
    const back = living.slice(0, 2);
    // 부족분 보충 — 육아가 모자라면 리빙 3번째부터, 리빙이 모자라면 육아 3번째부터
    const need = 4 - front.length - back.length;
    const extra =
      front.length < 2 ? living.slice(2, 2 + need) : parenting.slice(2, 2 + need);
    const items = [...front, ...back, ...extra].slice(0, 4);
    return {
      items,
      pinnedIds: new Set(items.filter(isPinned).map((p) => p.id)),
    };
  }, [posts, usedIds2, now]);

  const usedIds3 = useMemo(() => {
    const s = new Set(usedIds2);
    for (const p of radarPick.items) s.add(p.id);
    return s;
  }, [usedIds2, radarPick]);

  // 6. 마감미정 혜택 — deadline NULL만 (추정마감 카드와 별개 선반)
  const alwaysOpen = useMemo(
    () =>
      posts
        .filter((p) => p.deadline === null && !usedIds3.has(p.id))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 4),
    [posts, usedIds3]
  );

  // 6-2. 리빙 선반 — 어른·살림 제품(topic=living)만. 마감 임박 순 → 최신 순.
  //      카테고리 선반이라 존 A(키워드 레일 등)와는 중복 허용하되, 바로 위 추천 픽의 리빙 2장은 뺀다
  //      (같은 존 안에서 같은 카드가 두 번 보이면 안 됨).
  //      오늘 마감(D-0, "마감일!")인 카드는 뺀다 — 마감 레이더 몫이고 선반 맨 앞을 차지해 묻힘 (2026-10-08 은재)
  const livingShelf = useMemo(() => {
    const dl = (p: Post) => (p.deadline ? new Date(p.deadline).getTime() : Number.MAX_SAFE_INTEGER);
    const picked = new Set(radarPick.items.map((p) => p.id));
    return posts
      .filter(
        (p) => p.topic === "living" && !picked.has(p.id) && calcDDay(p.deadline)?.days !== 0
      )
      .sort((a, b) => dl(a) - dl(b) || b.created_at.localeCompare(a.created_at))
      .slice(0, 4);
  }, [posts, radarPick]);
  const livingCount = useMemo(() => posts.filter((p) => p.topic === "living").length, [posts]);

  // 7. 시기 허브 건수
  const stageCounts = useMemo(() => {
    const m = new Map<StageCategory, number>();
    for (const s of HUB_STAGES) m.set(s, 0);
    for (const p of posts) {
      for (const s of p.stage_categories) {
        if (m.has(s)) m.set(s, (m.get(s) ?? 0) + 1);
      }
    }
    return m;
  }, [posts]);

  const cardStatus = (id: string) =>
    statusHydrated ? statusMap[id] ?? null : null;

  return (
    <main className="mx-auto max-w-6xl px-4 pb-4 pt-2">
      {previewMode && <PreviewNotice viewMode={previewMode} />}

      {/* 1. 오늘의 레이더 브리핑 — 큰 분홍 카드 (2026-12-03 디자인 개편, 시안-1)
          예전 '마이레이더 / 오늘 새로 N건 스캔했어요' 브리핑을 대체. 숫자·앵커는 그대로. */}
      <HeroBriefing
        scan={scan}
        hasChildren={hasChildren}
        loggedIn={loggedIn}
        keywordTotal={keywordData.total}
      />

      {/* 검색바 — 탭하면 탐색 페이지 검색으로 */}
      <Link
        href="/explore?focus=1"
        data-tutorial="search"
        className="mb-3.5 flex items-center gap-2.5 rounded-full bg-white px-4 py-3 text-sm text-muted/80 shadow-soft"
      >
        <Icon3D name="search" size={18} priority /> 브랜드·키워드 검색
      </Link>

      {/* 0. 시기 허브 (상단) — 검색바 바로 아래 같은 허브를 한 번 더 (2026-09-12 은재).
          맨 아래 7번과 동일 컴포넌트. 튜토리얼 앵커는 위쪽(먼저 보이는 곳)에만. */}
      <div className="mb-2">
        <StageHub
          counts={stageCounts}
          livingCount={livingCount}
          myChildStages={myChildStages}
          hasChildren={hasChildren}
          tutorialAnchor="filter-pills"
          priority
        />
      </div>

      <AdSlot id="top_banner" />

      {/* 1-b. 막달 준비(임신 32주~예정일 전날) — 출산 준비물 체크리스트 한 줄 (C219) */}
      {prepDue && !GUIDE_UI_ENTRY_HIDDEN && (
        <Link
          href="/guide/birth-prep-list"
          data-track-zone="home_prep"
          onClick={() =>
            track("prep_inlink_click", { from: "home", zone: "home_prep" })
          }
          className="mb-4 flex items-center justify-between gap-2 rounded-xl bg-white px-3.5 py-2.5 text-xs ring-1 ring-rose-200 hover:bg-rose-50"
        >
          <span className="font-bold text-slate-800">
            출산이 가까워요 · 출산준비물 체크리스트(공식 수량)
          </span>
          <span className="shrink-0 font-bold text-rose-600">보기 →</span>
        </Link>
      )}

      {/* 2. 마감 레이더 — '오늘 밤 마감' (한 카드 안 목록) */}
      {deadlineRadar.items.length > 0 && (
        <section id="deadline-radar" className="mb-6 scroll-mt-16">
          <SectionHeader
            icon="clock"
            title={
              deadlineVisible.every(
                (p) => !p.deadline_unknown && calcDDay(p.deadline)?.days === 0
              )
                ? "오늘 밤 마감"
                : "마감 레이더 — 놓치기 전에"
            }
            right={
              <Link
                href="/explore"
                className="text-xs font-semibold text-muted"
              >
                마감 임박순 전체 ›
              </Link>
            }
          />
          {deadlineRadar.source !== "interested" && (
            <p className="-mt-1 mb-2 px-0.5 text-xs text-muted">
              {deadlineRadar.source === "my_child"
                ? "우리 아이 시기 중 3일 안에 마감되는 카드예요"
                : "3일 안에 마감되는 카드예요 · 관심 ★을 눌러두면 여기서 챙겨드려요"}
            </p>
          )}
          <div className="overflow-hidden rounded-[22px] bg-white shadow-soft md:grid md:grid-cols-3">
            {deadlineVisible.map((p, i) => (
              <CardSlot
                key={p.id}
                postId={p.id}
                zone="deadline_radar"
                position={i}
                listLen={deadlineVisible.length}
                meta={{ source: deadlineRadar.source, expanded: deadlineExpanded }}
              >
                <PostCardCompact post={p} first={i === 0} />
              </CardSlot>
            ))}
          </div>
          {/* 더보기 — 브리핑 칩 "오늘 마감 N건"으로 내려온 사람이 나머지를 찾을 수 있게 */}
          {(deadlineHidden > 0 || (loggedIn && interestedCount > 0)) && (
            <div className="mt-2 flex items-center gap-2">
              {deadlineHidden > 0 && (
                <button
                  type="button"
                  onClick={() => setDeadlineExpanded((v) => !v)}
                  className="flex-1 rounded-full bg-white py-2.5 text-xs font-bold text-accent-deep shadow-soft transition active:scale-[0.98]"
                >
                  {deadlineExpanded
                    ? "접기 ↑"
                    : `오늘 마감 ${deadlineHidden}건 더보기 ↓`}
                </button>
              )}
              {loggedIn && interestedCount > 0 && (
                <Link
                  href="/my"
                  className="shrink-0 rounded-full bg-white px-3.5 py-2.5 text-xs font-bold text-accent-deep shadow-soft"
                >
                  관심 {interestedCount}건 더 보기 →
                </Link>
              )}
            </div>
          )}
          {!loggedIn && (
            <p className="mt-2 px-0.5 text-xs text-muted">
              가입하면 찜한 카드를 계정에 보관하고, 마감 임박 소식을 알림에서
              챙겨드려요
            </p>
          )}
        </section>
      )}

      {/* 5. 추천 픽 — '곰이 고른 추천' */}
      {radarPick.items.length > 0 && (
        <section className="mb-6">
          <SectionHeader icon="star" title="엄빠곰이 고른 추천" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:gap-4">
            {radarPick.items.map((p, i) => (
              <div key={p.id} className="relative">
                {radarPick.pinnedIds.has(p.id) && (
                  <span className="pointer-events-none absolute right-2 top-2 z-10 flex items-center gap-1 rounded-full bg-white py-0.5 pl-0.5 pr-2 text-xs font-extrabold text-cocoa shadow">
                    <BearFace size={18} /> PICK
                  </span>
                )}
                <CardSlot
                  postId={p.id}
                  zone="editor_pick"
                  position={i}
                  listLen={radarPick.items.length}
                  meta={{ pinned: radarPick.pinnedIds.has(p.id), topic: p.topic }}
                >
                  <PostCard post={p} status={cardStatus(p.id)} />
                </CardSlot>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. 요즘 키워드 모아보기 */}
      {keywordData.entries.length > 0 && (
        <section id="keyword-news" className="mb-6 scroll-mt-16">
          <SectionHeader
            icon="bell"
            title="요즘 키워드 모아보기"
            right={
              <span className="text-xs font-semibold text-muted">
                최근 {KEYWORD_WINDOW_DAYS}일
              </span>
            }
          />
          <div className="-mx-4 mb-2 flex gap-1.5 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:px-0">
            {keywordData.entries.map((e) => (
              <button
                key={e.kw}
                type="button"
                onClick={() => setSelectedKw(e.kw)}
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  activeKwEntry?.kw === e.kw
                    ? "bg-accent text-white"
                    : "bg-white text-slate-600 shadow-soft"
                }`}
              >
                {e.kw} {e.matches.length}
              </button>
            ))}
          </div>
          {activeKwEntry && (
            <CardRail>
              {activeKwEntry.matches.slice(0, 8).map((p, i, arr) => (
                <RailCard key={p.id}>
                  <CardSlot
                    postId={p.id}
                    zone="keyword"
                    position={i}
                    listLen={arr.length}
                    meta={{ keyword: activeKwEntry.kw }}
                  >
                    <PostCard post={p} status={cardStatus(p.id)} />
                  </CardSlot>
                </RailCard>
              ))}
            </CardRail>
          )}
        </section>
      )}

      {/* 4. 우리 아이 시기 신규 */}
      {hasChildren && myChildNew.length > 0 && (
        <section className="mb-6">
          <SectionHeader
            icon="baby"
            title="우리 아이 시기, 새로 뜬 혜택"
            right={
              <span className="flex gap-1">
                {myChildStages
                  .filter((s) => s !== "all_ages")
                  .slice(0, 2)
                  .map((s) => (
                    <span
                      key={s}
                      className="rounded-full bg-blush px-2 py-0.5 text-xs font-bold text-rose-700"
                    >
                      {STAGE_LABELS[s]}
                    </span>
                  ))}
              </span>
            }
          />
          <CardRail>
            {myChildNew.map((p, i) => (
              <RailCard key={p.id}>
                <CardSlot
                  postId={p.id}
                  zone="my_child_new"
                  position={i}
                  listLen={myChildNew.length}
                >
                  <PostCard post={p} status={cardStatus(p.id)} />
                </CardSlot>
              </RailCard>
            ))}
          </CardRail>
        </section>
      )}

      {/* 4-변형. 로그인만(자녀 X) → 자녀 등록 유도 배너 */}
      {loggedIn && !hasChildren && (
        <section className="mb-6">
          <SectionHeader icon="baby" title="우리 아이 시기, 새로 뜬 혜택" />
          <Link
            href="/signup/profile"
            className="block rounded-[22px] border border-dashed border-rose-200 bg-white/80 px-4 py-5 text-center"
          >
            <p className="text-sm font-bold text-slate-800">
              생일만 넣으면, 매일 우리 아이 것만 골라드려요
            </p>
            <p className="mt-1 text-xs text-slate-500">
              임신 중이면 출산 예정일로도 돼요
            </p>
            <span className="mt-3 inline-block rounded-full bg-accent px-4 py-2 text-xs font-bold text-white">
              아이 정보 등록하기
            </span>
          </Link>
        </section>
      )}

      {/* 4-변형. 비로그인 → 실카드 2장 + 잠금 카드 */}
      {!loggedIn && guestStageTeaser && (
        <section className="mb-6">
          <SectionHeader
            icon={STAGE_ICON3D[guestStageTeaser.stage]}
            title={`${STAGE_LABELS[guestStageTeaser.stage]} 시기, 새로 뜬 혜택`}
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4">
            {guestStageTeaser.cards.map((p, i, arr) => (
              <CardSlot
                key={p.id}
                postId={p.id}
                zone="guest_teaser"
                position={i}
                listLen={arr.length}
                meta={{ stage: guestStageTeaser.stage }}
              >
                <PostCard post={p} status={cardStatus(p.id)} />
              </CardSlot>
            ))}
            <Link
              href="/signup"
              className="flex flex-col items-center justify-center gap-2 rounded-[22px] border border-dashed border-rose-300 bg-blush/50 px-4 py-6 text-center"
            >
              <Icon3D name="sparkles" size={32} />
              <p className="text-xs font-bold leading-snug text-rose-700">
                우리 아이 생일 등록하면
                <br />이 줄이 매일 자동으로 채워져요
              </p>
              <span className="rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-white">
                30초 가입하기
              </span>
            </Link>
          </div>
        </section>
      )}

      {/* 6. 마감미정 혜택 */}
      {alwaysOpen.length > 0 && (
        <Shelf tone="open">
          <SectionHeader
            icon="clock"
            title="마감미정 혜택"
            tone="open"
            right={
              <span className="text-xs font-semibold text-muted">
                천천히 봐도 돼요
              </span>
            }
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:gap-4">
            {alwaysOpen.map((p, i) => (
              <CardSlot
                key={p.id}
                postId={p.id}
                zone="deadline_unknown"
                position={i}
                listLen={alwaysOpen.length}
              >
                <PostCard post={p} status={cardStatus(p.id)} />
              </CardSlot>
            ))}
          </div>
        </Shelf>
      )}

      {/* 6-2. 리빙 선반 */}
      {livingShelf.length > 0 && (
        <Shelf tone="living">
          <SectionHeader
            icon="house"
            title="리빙 · 살림 혜택"
            tone="living"
            right={
              <Link
                href="/explore?topic=living"
                className="rounded-full bg-white px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200"
              >
                전체 보기 {livingCount}건 →
              </Link>
            }
          />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:gap-4">
            {livingShelf.map((p, i) => (
              <CardSlot
                key={p.id}
                postId={p.id}
                zone="living_shelf"
                position={i}
                listLen={livingShelf.length}
              >
                <PostCard post={p} status={cardStatus(p.id)} />
              </CardSlot>
            ))}
          </div>
        </Shelf>
      )}

      {/* 7. 시기별로 둘러보기 (검색바 아래 것과 같은 허브) */}
      <section className="mb-6">
        <SectionHeader icon="compass" title="시기별로 둘러보기" />
        <StageHub
          counts={stageCounts}
          livingCount={livingCount}
          myChildStages={myChildStages}
          hasChildren={hasChildren}
        />
        {/* 시기별 가이드(상설 글) 진입 — 맨 아래 허브에만 둔다(상단은 카드 탐색 우선) */}
        <GuideHubLink />
      </section>

      {/* 8. 전체 탐색 CTA */}
      <Link
        href="/explore"
        className="mb-4 block rounded-full bg-cocoa px-4 py-3.5 text-center text-sm font-bold text-white transition active:scale-[0.99]"
      >
        전체 {posts.length}건 카드 모두 보기 →
      </Link>
    </main>
  );
}

// ── 공통 부품 ─────────────────────────────────

function PreviewNotice({ viewMode }: { viewMode: string }) {
  const chip = (href: string, label: string, active: boolean) => (
    <Link
      href={href}
      className={`rounded-full px-2.5 py-1 text-xs font-bold ${
        active ? "bg-cocoa text-white" : "bg-white text-slate-500"
      }`}
    >
      {label}
    </Link>
  );
  return (
    <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2">
      <p className="text-xs font-bold text-amber-800">
        미리보기 — 로그인 상태별 화면 확인용 테스트 페이지
      </p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {chip("/test", "실제 내 상태", viewMode === "real")}
        {chip("/test?view=guest", "비로그인 화면", viewMode === "guest")}
        {chip("/test?view=member", "로그인만(자녀 X)", viewMode === "member")}
      </div>
    </div>
  );
}

type ShelfTone = "open" | "living";

/** 선반 패널 — 선반끼리 경계가 안 보여 리빙이 묻힌다는 피드백(2026-09-11)으로
 *  선반마다 옅은 색 패널로 감싼다. 카드(흰색)와 페이지(바탕)와 구분되는 톤만 쓴다. */
const SHELF_PANEL: Record<ShelfTone, string> = {
  open: "bg-slate-100/80 ring-slate-200/70",
  living: "bg-emerald-50 ring-emerald-200/80",
};
const SHELF_TITLE: Record<ShelfTone, string> = {
  open: "text-cocoa",
  living: "text-emerald-900",
};

function Shelf({ tone, children }: { tone: ShelfTone; children: React.ReactNode }) {
  return (
    <div className={`mb-5 rounded-[26px] p-3 ring-1 ${SHELF_PANEL[tone]}`}>{children}</div>
  );
}

function SectionHeader({
  icon,
  title,
  right,
  tone,
}: {
  icon?: Icon3DName;
  title: string;
  right?: React.ReactNode;
  tone?: ShelfTone;
}) {
  return (
    <div className="mb-2.5 flex items-center justify-between gap-2 px-0.5 pt-1">
      <h2
        className={`flex items-center gap-1.5 text-[17px] tracking-tight ${
          tone ? SHELF_TITLE[tone] : "text-cocoa"
        }`}
      >
        {icon && <Icon3D name={icon} size={22} />}
        {title}
      </h2>
      {right}
    </div>
  );
}

/** 시기 허브 — 검색바 아래(0)와 맨 아래(7)에서 같이 씀.
 *  모바일은 한 줄 6칸: 둥근 흰 카드 + 3D 아이콘 + 라벨 (시안-1). 내 아이 시기는 강조색 배경.
 *  md 이상은 건수까지. */
function StageHub({
  counts,
  livingCount,
  myChildStages,
  hasChildren,
  tutorialAnchor,
  priority,
}: {
  counts: Map<StageCategory, number>;
  /** 6번째 칸 = 리빙 (topic=living 건수) — 전연령 칸을 대체 */
  livingCount: number;
  myChildStages: StageCategory[];
  hasChildren: boolean;
  /** 온보딩 튜토리얼 앵커(data-tutorial) — 한 곳에만 지정 */
  tutorialAnchor?: string;
  /** 첫 화면 허브만 아이콘을 바로 받음 */
  priority?: boolean;
}) {
  // 시기 5칸 + 리빙 1칸을 같은 타일로 그린다
  const tiles = [
    ...HUB_STAGES.map((s) => ({
      key: s as string,
      href: `/explore?stage=${s}`,
      icon: STAGE_ICON3D[s],
      label: STAGE_LABELS[s],
      n: counts.get(s) ?? 0,
      mine: hasChildren && myChildStages.includes(s),
    })),
    {
      key: "living",
      href: "/explore?topic=living",
      icon: "house" as Icon3DName,
      label: "리빙",
      n: livingCount,
      mine: false,
    },
  ];
  return (
    <div
      data-tutorial={tutorialAnchor}
      className="grid grid-cols-6 gap-1.5 md:gap-2"
    >
      {tiles.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-label={t.mine ? `${t.label} (내 아이)` : t.label}
          className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-[18px] px-0.5 pb-2 pt-2.5 shadow-soft transition active:scale-95 md:min-h-16 md:px-2 md:py-3 ${
            t.mine ? "bg-accent text-white" : "bg-white text-slate-600"
          } ${t.n === 0 ? "opacity-50" : ""}`}
        >
          <Icon3D name={t.icon} size={30} priority={priority} />
          <span className="whitespace-nowrap text-xs font-bold leading-tight">
            {t.label}
          </span>
          <span
            className={`hidden text-xs md:block ${t.mine ? "text-white/80" : "text-muted"}`}
          >
            {t.n}건
          </span>
        </Link>
      ))}
    </div>
  );
}

/** 오늘 날짜 줄 — KST 기준 "12월 3일 목요일" */
function kstDateLine(): string {
  try {
    return new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul",
      month: "long",
      day: "numeric",
      weekday: "long",
    }).format(new Date());
  } catch {
    return "";
  }
}

/** 1. 히어로 브리핑 — 날짜 줄 + 큰 숫자 + 스탯 칩(앵커) + 오른쪽 곰 전신 */
function HeroBriefing({
  scan,
  hasChildren,
  loggedIn,
  keywordTotal,
}: {
  scan: { newToday: number; matchingTotal: number; closingToday: number };
  hasChildren: boolean;
  loggedIn: boolean;
  keywordTotal: number;
}) {
  // 문구 의미는 예전 브리핑과 같다 (오늘 새로 N건 / 우리 아이 맞춤 N건 / 스캔 중)
  const headline =
    scan.newToday > 0 ? (
      hasChildren ? (
        <>
          오늘 우리 아이 맞춤
          <br />
          <em className="not-italic text-accent-deep">{scan.newToday}건</em> 새로
          떴어요
        </>
      ) : (
        <>
          오늘 새로
          <br />
          <em className="not-italic text-accent-deep">{scan.newToday}건</em>{" "}
          찾았어요
        </>
      )
    ) : (
      <>
        엄빠 대신 매일
        <br />
        혜택 스캔 중 <span className="text-accent-deep">♥</span>
      </>
    );
  const subline = hasChildren
    ? `우리 아이 맞춤 혜택 ${scan.matchingTotal}건을 챙기고 있어요`
    : loggedIn
      ? "아이 정보를 등록하면 내 것만 골라드려요"
      : "매일 새 혜택을 자동으로 모으고 있어요";

  return (
    <section
      data-tutorial="scan-banner"
      className="relative mb-3.5 min-h-[150px] overflow-hidden rounded-[26px] bg-gradient-to-br from-blush via-[#FFE9E4] to-cream py-4 pl-[18px] pr-[120px]"
      title={subline}
    >
      <p
        className="text-xs font-bold text-[#B0586A]"
        suppressHydrationWarning
      >
        {kstDateLine()}
      </p>
      <p className="font-round mt-1 text-[23px] leading-tight text-cocoa">
        {headline}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {scan.closingToday > 0 && (
          <a
            href="#deadline-radar"
            className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1.5 text-xs font-bold text-cocoa shadow-[0_2px_8px_rgba(200,90,110,0.12)]"
          >
            <Icon3D name="clock" size={15} priority />
            오늘 마감 {scan.closingToday}
          </a>
        )}
        {keywordTotal > 0 && (
          <a
            href="#keyword-news"
            className="flex items-center gap-1 rounded-full bg-white px-2.5 py-1.5 text-xs font-bold text-cocoa shadow-[0_2px_8px_rgba(200,90,110,0.12)]"
          >
            <Icon3D name="bell" size={15} priority />
            새소식 {keywordTotal}
          </a>
        )}
      </div>
      <BearPoseImage
        pose="point"
        height={160}
        priority
        className="absolute -bottom-3.5 right-1 drop-shadow-[0_8px_10px_rgba(180,90,90,0.18)]"
      />
    </section>
  );
}

/** 2. 컴팩트 줄 — 마감 레이더 전용 (썸네일 + 브랜드·제목 + D-day). 한 카드 안 목록의 한 줄 */
function PostCardCompact({ post, first }: { post: Post; first?: boolean }) {
  const dday = calcDDay(post.deadline);
  const isToday = dday?.days === 0 && !post.deadline_unknown;
  return (
    <Link
      href={`/post/${post.id}`}
      className={`flex items-center gap-3 px-3 py-2.5 transition active:bg-paper ${
        first ? "" : "border-t border-line md:border-t-0"
      }`}
    >
      <div className="relative h-[50px] w-[50px] shrink-0 overflow-hidden rounded-[14px] bg-slate-100">
        {post.thumbnail_url ? (
          <Image
            src={post.thumbnail_url}
            alt=""
            fill
            sizes="50px"
            className="object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <BearFace size={30} />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        {post.brand_name && (
          <p className="truncate text-xs font-bold text-accent-deep">
            {post.brand_name}
          </p>
        )}
        <p className="line-clamp-2 text-sm font-bold leading-snug text-cocoa">
          {post.title}
        </p>
      </div>
      {dday && (
        <span
          className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-extrabold ${
            post.deadline_unknown
              ? "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
              : dday.urgent
                ? "bg-accent text-white"
                : "bg-blush text-accent-deep"
          }`}
          title={
            post.deadline_unknown
              ? "마감 추정 — 원문에서 정확한 마감을 확인하세요"
              : undefined
          }
        >
          {post.deadline_unknown
            ? `~${dday.label} 추정`
            : isToday
              ? "오늘"
              : dday.label}
        </span>
      )}
    </Link>
  );
}

/** 가로 카드 레일 — 모바일: 158px 카드 + 다음 카드 peek, 데스크탑(md+): 4열 그리드 */
function CardRail({ children }: { children: React.ReactNode }) {
  return (
    <div className="-mx-4 flex snap-x gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:mx-0 md:grid md:grid-cols-4 md:gap-4 md:overflow-visible md:px-0 md:pb-0">
      {children}
    </div>
  );
}

function RailCard({ children }: { children: React.ReactNode }) {
  return <div className="w-[158px] shrink-0 snap-start md:w-auto">{children}</div>;
}
