"use client";

// ============================================
// ExploreView — 탐색 화면 (/explore)
// 2026-07 홈 개편: 전체 그리드·검색·필터가 홈에서 여기로 분리됨.
//
// - 필터 pill 4행 → sticky 컨트롤바 1행(필터 버튼 + 활성 칩 + 정렬)
// - 필터 바텀시트: 시기·유형 다중선택 + 주제 + "N건 보기" 실시간 건수 CTA
// - 전 필터 상태 URL 동기화(history.replaceState) → 상세 복귀·새로고침·공유 보존
//   초기 필터는 서버 props가 아니라 useSearchParams(현재 URL)에서 읽는다 —
//   replaceState는 Next 라우터 캐시의 RSC 페이로드를 갱신하지 않아서, 상세에서
//   router.back()으로 돌아오면 필터 없는 옛 페이로드가 재사용돼 필터가 전부
//   풀리는 버그가 있었다(2026-09-17 테스터 피드백 "육아 필터가 사라짐").
// - 그리드 24장 청크 렌더 + 무한스크롤(IntersectionObserver, '더 보기' 폴백)
// - 0건 빈 상태: 어떤 필터를 풀지 원탭 제안
// - 검색·필터 전부 인메모리(현 규모 ≤300건) — 발행 1,000건 도달 시 서버 keyset 전환
// ============================================

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import type { Post, StageCategory } from "@/shared/types/post";
import {
  STAGE_LABELS,
  TYPE_LABELS,
  TOPIC_LABELS,
  ACTIVE_STAGE_CATEGORIES,
  ACTIVE_TYPE_TAGS,
  ACTIVE_TOPIC_CATEGORIES,
} from "@/shared/types/post";
import { BearPoseImage, Icon3D } from "@/shared/ui/Icon3D";
import { PostCard } from "@/modules/content/ui/PostCard";
import { CardSlot } from "@/modules/analytics/ui/CardSlot";
import { AdSlot } from "@/modules/advertising/ui/AdSlot";
import { SignupSheet } from "@/modules/user/ui/SignupSheet";
import { VISITED_LIST_KEY } from "@/modules/content/ui/BackToListLink";
import { sortPosts } from "@/modules/discovery/service";
import type { SortMode } from "@/modules/content/service";
import { track } from "@/modules/analytics/service";
import { GuideStageLinks } from "@/modules/guide/ui/GuideStageLinks";
import { GUIDE_CATALOG } from "@/modules/guide/content/catalog";
import { GUIDE_UI_ENTRY_HIDDEN } from "@/modules/guide/constants";
import { getGuideAffiliate, hasAffiliateLinks } from "@/modules/guide/affiliate";
import { AD_BADGE_LABEL } from "@/modules/guide/disclosure";
import {
  EXPLORE_BRIDGE_MODE,
  isBridgeEnabled,
  resolveGuideBridge,
} from "@/modules/discovery/guideBridge";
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
  statusMap: Record<string, UserPostStatusValue>;
  todayStartIso: string;
}

interface FilterState {
  q: string;
  stages: string[]; // StageCategory 또는 'my_child'(단독)
  types: string[];
  topic: string; // 'all' | TopicCategory
  today: boolean;
}

const CHUNK = 24;

// 검색어 → 준비 체크리스트 가이드 다리(C546 · 0012). 배포된 가이드만(미배포 slug 숨김).
const LIVE_GUIDE_SLUGS: ReadonlySet<string> = new Set(GUIDE_CATALOG.map((g) => g.slug));
const BRIDGE_ON = isBridgeEnabled(EXPLORE_BRIDGE_MODE, GUIDE_UI_ENTRY_HIDDEN);
/** 타이핑 중간 글자('카시'→'카시트')에 view 가 찍히지 않게 멈춘 뒤에만 센다 */
const BRIDGE_VIEW_DELAY_MS = 700;

// 스크롤·로드 위치 복원 (테스터 피드백: "상세·원문 다녀오면 처음부터 다시 무한 내리기")
// - RESTORE_KEY: 마지막 탐색 상태(필터 URL·스크롤·로드 청크) 스냅샷
// - RETURN_FLAG: 카드 상세로 이동하는 클릭 순간에 심는 "돌아올 예정" 표시
//   → 복원은 (a) 이 플래그가 있거나 (b) 문서 자체가 reload/back_forward로
//   열린 경우(원문 다녀온 뒤 탭 리로드)에만. 홈→탐색 새 진입은 항상 맨 위.
const RESTORE_KEY = "umbba:explore-state";
const RETURN_FLAG = "umbba:explore-return";
const RESTORE_TTL_MS = 30 * 60 * 1000;

function normText(s: string): string {
  return s.toLowerCase().normalize("NFKC");
}

function parseCsv(v: string | null): string[] {
  return (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

// URL 파라미터 → 필터 상태 (아래 URL 동기화 effect의 역방향. 둘이 짝이어야 한다)
// q, stage(콤마 다중), type(콤마 다중), topic, sort, today=1
function readFiltersFromUrl(sp: URLSearchParams): {
  filters: FilterState;
  sort: SortMode;
} {
  return {
    filters: {
      q: sp.get("q") ?? "",
      stages: parseCsv(sp.get("stage")),
      types: parseCsv(sp.get("type")),
      topic: sp.get("topic") ?? "all",
      today: sp.get("today") === "1",
    },
    sort: sp.get("sort") === "created_desc" ? "created_desc" : "deadline_asc",
  };
}

export function ExploreView({
  posts,
  loggedIn,
  hasChildren,
  myChildStages,
  statusMap: serverStatusMap,
  todayStartIso,
}: Props) {
  // 현재 URL이 필터의 단일 진실원. 첫 SSR·새로고침·공유 링크는 물론, 상세에서
  // 뒤로가기로 복귀할 때도(라우터 캐시 재사용) 브라우저가 복원한 URL을 그대로 읽는다.
  // 마운트 시 1회만 읽고 이후엔 로컬 state가 이끈다(아래 effect가 URL로 되쓴다).
  const searchParams = useSearchParams();
  const [initial] = useState(() => ({
    ...readFiltersFromUrl(searchParams),
    autoFocusSearch: searchParams.get("focus") === "1",
  }));
  const [filters, setFilters] = useState<FilterState>(initial.filters);
  const [sort, setSort] = useState<SortMode>(initial.sort);
  const [sheetOpen, setSheetOpen] = useState(false);
  // 비로그인 소프트 게이트 — 첫 24장은 자유, 그 이후는 가입 시트 (30일 데이터 근거)
  const [gateOpen, setGateOpen] = useState(false);
  const [visibleCount, setVisibleCount] = useState(CHUNK);
  const searchRef = useRef<HTMLInputElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  // 복원 대상 스크롤 — 목표 청크(minCount)가 렌더된 뒤에만 적용해야 해서 ref로 보류
  const pendingScrollRef = useRef<{ y: number; minCount: number } | null>(null);

  // 체크 상태 — 로그인: 서버 맵, 비로그인: localStorage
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

  useEffect(() => {
    if (initial.autoFocusSearch) searchRef.current?.focus();
  }, [initial.autoFocusSearch]);

  // URL 동기화 — 서버 왕복 없이 주소만 갱신 (뒤로가기·공유·새로고침 보존)
  useEffect(() => {
    const p = new URLSearchParams();
    if (filters.q.trim()) p.set("q", filters.q.trim());
    if (filters.stages.length) p.set("stage", filters.stages.join(","));
    if (filters.types.length) p.set("type", filters.types.join(","));
    if (filters.topic !== "all") p.set("topic", filters.topic);
    if (sort !== "deadline_asc") p.set("sort", sort);
    if (filters.today) p.set("today", "1");
    const qs = p.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
  }, [filters, sort]);

  // 필터 적용 (다중선택 지원 — 기존 filterPosts는 단일선택이라 여기서 확장)
  function applyFilters(list: Post[], f: FilterState): Post[] {
    let out = list;
    const q = normText(f.q.trim());
    if (q) {
      // body는 검색 대상에서 제외(2026-08-29) — 캡션 꼬리의 업체 상용구·타제품 나열이
      // 무관 카드를 끌어올림(유모차 감사: 오염 노출의 41%가 body-only 매칭).
      // 동의어 커버는 search_keywords 몫(2차 AI 검수가 보정).
      out = out.filter((p) =>
        [p.title, p.brand_name ?? "", p.search_keywords ?? ""].some((field) =>
          normText(field).includes(q)
        )
      );
    }
    if (f.stages.includes("my_child")) {
      out = out.filter(
        (p) =>
          p.stage_categories.some((s) => myChildStages.includes(s)) ||
          p.stage_categories.includes("all_ages")
      );
    } else if (f.stages.length > 0) {
      // 특정 시기 = 그 시기 태그가 붙은 카드만 (정확 매칭).
      // 2026-09-12: 예전엔 전연령 카드를 같이 넣었는데, 리빙(어른·살림)이 전부 전연령이라
      // "임신중 21건" 허브 칩을 눌렀더니 107건이 나오는 불일치가 생겼다. 전연령은 "전연령" 칩·
      // 리빙 탭으로 따로 본다. (홈 허브 칩 stageCounts 와 같은 기준이어야 건수가 맞는다)
      out = out.filter((p) =>
        p.stage_categories.some((s) => f.stages.includes(s))
      );
    }
    if (f.types.length > 0) {
      out = out.filter((p) => p.type_tags.some((t) => f.types.includes(t)));
    }
    if (f.topic !== "all") {
      out = out.filter((p) => p.topic === f.topic);
    }
    if (f.today) {
      out = out.filter((p) => p.created_at >= todayStartIso);
    }
    return out;
  }

  const shown = useMemo(
    () =>
      sortPosts(
        applyFilters(posts, filters),
        filters.today ? "created_desc" : sort
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [posts, filters, sort, myChildStages, todayStartIso]
  );

  // 신청함 카드는 맨 뒤로 (기존 홈과 동일 규칙)
  const ordered = useMemo(() => {
    if (!statusHydrated) return shown;
    const rest: Post[] = [];
    const applied: Post[] = [];
    for (const p of shown) {
      (statusMap[p.id] === "applied" ? applied : rest).push(p);
    }
    return rest.concat(applied);
  }, [shown, statusMap, statusHydrated]);

  // "내 아이" 필터는 2섹션 (2026-09-12 은재): 내 아이 시기에 정확히 맞는 카드를 위에, 전연령(리빙·가족 단위)
  // 카드는 "전연령 신청 가능 상품도 확인하세요" 섹션으로 아래에. 건수(N건)는 둘을 합친 그대로.
  // 정렬·신청함 맨뒤 규칙은 ordered 에서 이미 적용됐고, 여기선 순서를 보존한 채 둘로 가른다.
  const myChildSplit = useMemo(() => {
    if (!filters.stages.includes("my_child")) return null;
    const mine: Post[] = [];
    const allAges: Post[] = [];
    for (const p of ordered) {
      const exact = p.stage_categories.some(
        (s) => s !== "all_ages" && myChildStages.includes(s)
      );
      (exact ? mine : allAges).push(p);
    }
    return { mine, allAges };
  }, [ordered, filters.stages, myChildStages]);
  const display = useMemo(
    () => (myChildSplit ? [...myChildSplit.mine, ...myChildSplit.allAges] : ordered),
    [myChildSplit, ordered]
  );
  // 섹션 헤더를 끼울 자리 — 전연령 섹션이 비어 있으면 헤더 없음
  const allAgesStart =
    myChildSplit && myChildSplit.allAges.length > 0 ? myChildSplit.mine.length : -1;

  // 필터 변경 시 청크 리셋
  useEffect(() => {
    setVisibleCount(CHUNK);
  }, [filters, sort]);

  // 마운트: "목록 거쳐감" 플래그 + 조건부 스크롤·청크 복원
  // (청크 리셋 effect보다 뒤에 선언 — 마운트 시 리셋 후 복원값이 이기도록)
  useEffect(() => {
    try {
      sessionStorage.setItem(VISITED_LIST_KEY, "1");
    } catch {}
    try {
      const nav = performance.getEntriesByType("navigation")[0] as
        | PerformanceNavigationTiming
        | undefined;
      const docReturn =
        nav && (nav.type === "reload" || nav.type === "back_forward");
      const flagReturn = sessionStorage.getItem(RETURN_FLAG) === "1";
      sessionStorage.removeItem(RETURN_FLAG);
      if (!docReturn && !flagReturn) return;

      const raw = sessionStorage.getItem(RESTORE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        search: string;
        scrollY: number;
        visibleCount: number;
        ts: number;
      };
      if (saved.search !== location.search) return;
      if (Date.now() - saved.ts > RESTORE_TTL_MS) return;

      // 비로그인은 게이트 한도(첫 청크)까지만 복원
      const targetCount = loggedIn
        ? saved.visibleCount
        : Math.min(saved.visibleCount, CHUNK);
      pendingScrollRef.current = { y: saved.scrollY, minCount: targetCount };
      if (targetCount > CHUNK) setVisibleCount(targetCount);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 복원 스크롤 — 목표 청크가 렌더 커밋된 뒤에만 적용.
  // rAF는 백그라운드 탭에서 얼어붙고, Next 자체 스크롤 복원이 뒤늦게
  // 짧은(복원 전) 문서 높이로 클램프해 덮어쓸 수 있어 → 즉시 1회 + 지연 2회 보정.
  useEffect(() => {
    const pending = pendingScrollRef.current;
    if (pending == null || visibleCount < pending.minCount) return;
    pendingScrollRef.current = null;
    const y = pending.y;
    window.scrollTo(0, y);
    const t1 = window.setTimeout(() => window.scrollTo(0, y), 80);
    const t2 = window.setTimeout(() => window.scrollTo(0, y), 300);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [visibleCount]);

  // 탐색 상태 저장 — 스크롤(스로틀)·청크 변경 시 스냅샷 갱신
  useEffect(() => {
    const save = () => {
      try {
        sessionStorage.setItem(
          RESTORE_KEY,
          JSON.stringify({
            search: location.search,
            scrollY: Math.round(window.scrollY),
            visibleCount,
            ts: Date.now(),
          })
        );
      } catch {}
    };
    save();
    let t: number | null = null;
    const onScroll = () => {
      if (t !== null) return;
      t = window.setTimeout(() => {
        t = null;
        save();
      }, 250);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (t !== null) window.clearTimeout(t);
    };
  }, [visibleCount]);

  // 카드 상세로 나가는 클릭 순간 최종 스냅샷 + "돌아올 예정" 플래그
  function markLeavingToPost(e: React.MouseEvent) {
    const target = e.target as HTMLElement;
    if (!target.closest('a[href^="/post/"]')) return;
    try {
      sessionStorage.setItem(RETURN_FLAG, "1");
      sessionStorage.setItem(
        RESTORE_KEY,
        JSON.stringify({
          search: location.search,
          scrollY: Math.round(window.scrollY),
          visibleCount,
          ts: Date.now(),
        })
      );
    } catch {}
  }

  // 무한스크롤 — 센티널 관찰, 실패 시 '더 보기' 버튼 폴백 (로그인 사용자만)
  useEffect(() => {
    if (!loggedIn) return; // 비로그인은 첫 청크까지 — 이후는 가입 게이트
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((n) => Math.min(n + CHUNK, ordered.length));
        }
      },
      { rootMargin: "600px" }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ordered.length, loggedIn]);

  const activeFilterCount =
    (filters.stages.length > 0 ? 1 : 0) +
    (filters.types.length > 0 ? 1 : 0) +
    (filters.topic !== "all" ? 1 : 0) +
    (filters.today ? 1 : 0);

  function removeStage(v: string) {
    setFilters((f) => ({ ...f, stages: f.stages.filter((s) => s !== v) }));
  }
  function removeType(v: string) {
    setFilters((f) => ({ ...f, types: f.types.filter((t) => t !== v) }));
  }
  function resetFilters() {
    setFilters((f) => ({ ...f, stages: [], types: [], topic: "all", today: false }));
  }

  // 검색 다리 — 결과 목록·순서와 무관한 위 1줄. 검색어(q_norm)당 view 1회.
  const bridge = useMemo(() => {
    if (!BRIDGE_ON || !filters.q.trim()) return null;
    const hit = resolveGuideBridge(filters.q, LIVE_GUIDE_SLUGS);
    if (!hit) return null;
    const aff = hit.kind === "prep" ? getGuideAffiliate(hit.slug) : null;
    return { ...hit, sponsored: Boolean(aff && hasAffiliateLinks(aff)) };
  }, [filters.q]);
  const bridgeSeenRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!bridge) return;
    const key = bridge.qNorm;
    if (bridgeSeenRef.current.has(key)) return;
    const t = window.setTimeout(() => {
      bridgeSeenRef.current.add(key);
      track("explore_guide_bridge_view", {
        q_norm: bridge.qNorm,
        slug: bridge.slug,
        kind: bridge.kind,
        sponsored: bridge.sponsored,
      });
    }, BRIDGE_VIEW_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [bridge]);

  const cardStatus = (id: string) =>
    statusHydrated ? statusMap[id] ?? null : null;

  return (
    <main className="mx-auto max-w-6xl px-4 py-4">
      {/* 상단: 뒤로 + 검색 */}
      <div className="mb-3 flex items-center gap-2">
        <Link
          href="/"
          aria-label="홈으로"
          className="shrink-0 rounded-full p-2 text-slate-500 transition hover:bg-slate-100"
        >
          ←
        </Link>
        <form
          className="relative flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            track("search", { q: filters.q.trim(), surface: "test_explore" });
            searchRef.current?.blur();
          }}
        >
          <input
            ref={searchRef}
            type="search"
            value={filters.q}
            onChange={(e) =>
              setFilters((f) => ({ ...f, q: e.target.value }))
            }
            placeholder="브랜드·키워드 검색"
            className="w-full rounded-full border border-transparent bg-white px-4 py-3 pl-11 text-sm shadow-soft outline-none focus:border-rose-300"
          />
          <button
            type="submit"
            aria-label="검색"
            className="absolute left-2.5 top-1/2 -translate-y-1/2 rounded-full p-1.5"
          >
            <Icon3D name="search" size={18} priority />
          </button>
          {filters.q && (
            <button
              type="button"
              aria-label="검색어 지우기"
              onClick={() => setFilters((f) => ({ ...f, q: "" }))}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-100"
            >
              ✕
            </button>
          )}
        </form>
      </div>

      {/* sticky 컨트롤바 — 스크롤 어디서든 필터·정렬 접근 */}
      {/* 모바일 미니헤더 실측 57px + 노치 안전영역(pt-safe) 아래에 붙임 */}
      <div className="sticky top-[calc(57px+env(safe-area-inset-top))] z-30 -mx-4 mb-4 border-b border-line bg-paper/90 px-4 py-2 backdrop-blur md:top-[61px]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSheetOpen(true)}
            className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-xs font-bold transition ${
              activeFilterCount > 0
                ? "bg-cocoa text-white"
                : "bg-white text-slate-700 shadow-soft"
            }`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <line x1="4" y1="7" x2="20" y2="7" />
              <line x1="4" y1="17" x2="20" y2="17" />
              <circle cx="9" cy="7" r="2.2" fill="currentColor" />
              <circle cx="15" cy="17" r="2.2" fill="currentColor" />
            </svg>
            필터
            {activeFilterCount > 0 && (
              <span className="rounded-full bg-accent px-1.5 text-xs text-white">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* 활성 필터 칩 (개별 해제) */}
          <div className="flex flex-1 gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {filters.stages.map((s) => (
              <FilterChip
                key={s}
                label={s === "my_child" ? "♥ 내 아이" : STAGE_LABELS[s as StageCategory] ?? s}
                onRemove={() => removeStage(s)}
              />
            ))}
            {filters.types.map((t) => (
              <FilterChip
                key={t}
                label={TYPE_LABELS[t as keyof typeof TYPE_LABELS] ?? t}
                onRemove={() => removeType(t)}
              />
            ))}
            {filters.topic !== "all" && (
              <FilterChip
                label={TOPIC_LABELS[filters.topic as keyof typeof TOPIC_LABELS] ?? filters.topic}
                onRemove={() => setFilters((f) => ({ ...f, topic: "all" }))}
              />
            )}
            {filters.today && (
              <FilterChip
                label="오늘 등록"
                onRemove={() => setFilters((f) => ({ ...f, today: false }))}
              />
            )}
          </div>

          {/* 정렬 토글 (마감 임박순 ↔ 최신 등록순) */}
          {!filters.today && (
            <button
              type="button"
              onClick={() => {
                const next: SortMode =
                  sort === "deadline_asc" ? "created_desc" : "deadline_asc";
                setSort(next);
                track("filter_change", {
                  key: "sort",
                  value: next,
                  surface: "test_explore",
                });
              }}
              className="shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-slate-600 ring-1 ring-slate-200"
            >
              {sort === "deadline_asc" ? "마감 임박순" : "최신 등록순"} ⇅
            </button>
          )}
        </div>
      </div>

      {/* 시기 필터가 하나면 그 시기 가이드로 가는 링크 줄 (2026-10 시기별 가이드) */}
      {filters.stages.length === 1 &&
        filters.stages[0] !== "my_child" &&
        filters.stages[0] in STAGE_LABELS && (
          <GuideStageLinks stage={filters.stages[0] as StageCategory} />
        )}

      {/* 결과 헤더 */}
      <p className="mb-3 text-xs text-slate-500">
        {filters.q ? `"${filters.q}" 검색 결과 · ` : ""}
        {shown.length}건
        {filters.today && " · 오늘 등록"}
      </p>

      {/* 검색어 → 준비 체크리스트 가이드 1줄 (C546 · 0012). 결과 카드 목록·순서는 그대로 */}
      {bridge && (
        <Link
          href={bridge.href}
          data-track-zone="explore_guide_bridge"
          data-bridge-slug={bridge.slug}
          data-bridge-kind={bridge.kind}
          data-mode={bridge.sponsored ? "affiliate" : "checklist"}
          onClick={() =>
            track("explore_guide_bridge_click", {
              q_norm: bridge.qNorm,
              slug: bridge.slug,
              kind: bridge.kind,
              sponsored: bridge.sponsored,
            })
          }
          className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-white px-3.5 py-2.5 text-xs ring-1 ring-rose-200 hover:bg-rose-50"
        >
          <span className="flex min-w-0 items-center gap-1.5">
            {bridge.sponsored && (
              <span className="shrink-0 rounded-full bg-amber-800 px-[7px] py-0.5 text-[11px] font-extrabold text-white">
                {AD_BADGE_LABEL}
              </span>
            )}
            <span className="truncate font-bold text-slate-800">{bridge.lead}</span>
          </span>
          <span className="shrink-0 font-bold text-rose-600">{bridge.cta}</span>
        </Link>
      )}

      {/* 필터 적용 시 광고 슬롯 (기존 홈의 category_top 자리 승계, Phase 1 = null) */}
      {activeFilterCount > 0 && (
        <AdSlot
          id="category_top"
          context={{ stage: filters.stages[0], type: filters.types[0] }}
        />
      )}

      {/* 그리드 */}
      {ordered.length === 0 ? (
        <EmptyState filters={filters} onRemoveStage={removeStage} onRemoveType={removeType} onReset={resetFilters} onClearQ={() => setFilters((f) => ({ ...f, q: "" }))} />
      ) : (
        <>
          <div
            className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4"
            onClickCapture={markLeavingToPost}
          >
            {display.slice(0, visibleCount).map((post, i) => (
              <Fragment key={post.id}>
                {/* "내 아이" 2섹션 헤더 — 그리드 한 줄을 통째로 차지(col-span-full) */}
                {myChildSplit && i === 0 && myChildSplit.mine.length > 0 && (
                  <SectionDivider
                    tone="mine"
                    title="우리 아이 시기 맞춤"
                    count={myChildSplit.mine.length}
                    sub={myChildStages.map((s) => STAGE_LABELS[s]).join(" · ")}
                  />
                )}
                {i === allAgesStart && (
                  <SectionDivider
                    tone="all"
                    title="전연령 신청 가능 상품도 확인하세요"
                    count={myChildSplit?.allAges.length ?? 0}
                    sub="리빙·가족 단위 혜택 — 시기와 상관없이 신청할 수 있어요"
                  />
                )}
                <CardSlot
                  postId={post.id}
                  zone="explore_grid"
                  position={i}
                  listLen={Math.min(visibleCount, display.length)}
                  meta={{
                    sort,
                    filter_count: activeFilterCount,
                    ...(myChildSplit ? { section: i < myChildSplit.mine.length ? "mine" : "all_ages" } : {}),
                  }}
                >
                  <PostCard post={post} status={cardStatus(post.id)} priority={i < 4} />
                </CardSlot>
              </Fragment>
            ))}
          </div>
          {visibleCount < ordered.length &&
            (loggedIn ? (
              <div className="py-6 text-center">
                <div ref={sentinelRef} aria-hidden />
                <button
                  type="button"
                  onClick={() =>
                    setVisibleCount((n) => Math.min(n + CHUNK, ordered.length))
                  }
                  className="rounded-full bg-white px-5 py-2.5 text-xs font-bold text-slate-600 ring-1 ring-slate-200"
                >
                  더 보기 ({ordered.length - visibleCount}건 남음)
                </button>
              </div>
            ) : (
              // 비로그인 소프트 게이트 — 첫 청크(24장)까지 가치를 보여준 뒤 가입 제안
              <div className="py-6 text-center">
                <p className="text-xs text-slate-500">
                  아직 {ordered.length - visibleCount}건이 더 있어요
                </p>
                <button
                  type="button"
                  onClick={() => {
                    track("lock_click", {
                      surface: "explore_more",
                      target: "open_sheet",
                    });
                    setGateOpen(true);
                  }}
                  className="mt-2 rounded-full bg-accent px-6 py-3 text-sm font-bold text-white transition hover:bg-accent-deep active:scale-[0.99]"
                >
                  가입하고 나머지 {ordered.length - visibleCount}건 보기
                </button>
              </div>
            ))}
        </>
      )}

      {/* 비로그인 가입 게이트 시트 */}
      {gateOpen && (
        <SignupSheet
          surface="explore_more"
          next={window.location.pathname + window.location.search}
          headline="나머지 카드도 놓치지 마세요"
          sub={
            <>
              가입하면 전체 카드를 자유롭게 보고,
              <br />
              우리 아이 시기 맞춤으로 골라드려요 ♥
            </>
          }
          onClose={() => setGateOpen(false)}
        />
      )}

      {/* 필터 바텀시트 */}
      {sheetOpen && (
        <FilterSheet
          posts={posts}
          filters={filters}
          hasChildren={hasChildren}
          applyFiltersFn={applyFilters}
          onApply={(next) => {
            setFilters(next);
            setSheetOpen(false);
            track("filter_change", {
              key: "sheet_apply",
              value: JSON.stringify({
                stages: next.stages,
                types: next.types,
                topic: next.topic,
                today: next.today,
              }),
              surface: "test_explore",
            });
          }}
          onClose={() => setSheetOpen(false)}
        />
      )}
    </main>
  );
}

// ── 부품 ─────────────────────────────────────

function FilterChip({
  label,
  onRemove,
}: {
  label: string;
  onRemove: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onRemove}
      className="flex shrink-0 items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 ring-1 ring-rose-200"
    >
      {label} <span aria-hidden className="text-rose-400">✕</span>
    </button>
  );
}

/** "내 아이" 필터 2섹션 구분선 — 그리드 안에서 한 줄 전체(col-span-full) */
function SectionDivider({
  tone,
  title,
  count,
  sub,
}: {
  tone: "mine" | "all";
  title: string;
  count: number;
  sub?: string;
}) {
  const box =
    tone === "mine"
      ? "border-rose-200 bg-rose-50/70 text-rose-800"
      : "border-emerald-200 bg-emerald-50/70 text-emerald-800";
  return (
    <div className={`col-span-full ${tone === "all" ? "mt-2" : ""}`}>
      <div className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${box}`}>
        <div className="flex min-w-0 items-center gap-2">
          <Icon3D name={tone === "mine" ? "heart" : "house"} size={22} />
          <div className="min-w-0">
          <p className="text-xs font-bold">{title}</p>
          {sub && <p className="mt-0.5 text-xs leading-snug opacity-80">{sub}</p>}
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-white/80 px-2 py-0.5 text-xs font-bold">
          {count}건
        </span>
      </div>
    </div>
  );
}

function EmptyState({
  filters,
  onRemoveStage,
  onRemoveType,
  onReset,
  onClearQ,
}: {
  filters: FilterState;
  onRemoveStage: (v: string) => void;
  onRemoveType: (v: string) => void;
  onReset: () => void;
  onClearQ: () => void;
}) {
  // 마지막에 푸는 걸 제안할 필터들 — 유형 → 시기 → 검색어 순으로 완화 제안
  const suggestions: Array<{ label: string; action: () => void }> = [];
  for (const t of filters.types) {
    suggestions.push({
      label: `'${TYPE_LABELS[t as keyof typeof TYPE_LABELS] ?? t}' 빼고 보기`,
      action: () => onRemoveType(t),
    });
  }
  for (const s of filters.stages) {
    if (s === "my_child") continue;
    suggestions.push({
      label: `'${STAGE_LABELS[s as StageCategory] ?? s}' 빼고 보기`,
      action: () => onRemoveStage(s),
    });
  }
  if (filters.q.trim()) {
    suggestions.push({ label: "검색어 지우고 보기", action: onClearQ });
  }

  return (
    <div className="py-10 text-center">
      <BearPoseImage pose="surprise" height={140} className="mx-auto mb-2" />
      <p className="font-round text-[15px] text-cocoa">이 조합은 0건이에요</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {suggestions.slice(0, 3).map((s) => (
          <button
            key={s.label}
            type="button"
            onClick={s.action}
            className="rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-600 ring-1 ring-slate-200"
          >
            {s.label}
          </button>
        ))}
        <button
          type="button"
          onClick={onReset}
          className="rounded-full bg-accent px-4 py-2 text-xs font-bold text-white"
        >
          필터 초기화
        </button>
      </div>
    </div>
  );
}

/** 필터 바텀시트 — 다중선택 + 실시간 "N건 보기" CTA */
function FilterSheet({
  posts,
  filters,
  hasChildren,
  applyFiltersFn,
  onApply,
  onClose,
}: {
  posts: Post[];
  filters: FilterState;
  hasChildren: boolean;
  applyFiltersFn: (list: Post[], f: FilterState) => Post[];
  onApply: (next: FilterState) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<FilterState>(filters);

  // 시트 열려있는 동안 배경 스크롤 잠금
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const count = useMemo(
    () => applyFiltersFn(posts, draft).length,
    [posts, draft, applyFiltersFn]
  );

  function toggleStage(v: string) {
    setDraft((d) => {
      if (v === "my_child") {
        // 💛 내 아이는 단독 선택 (자녀 시기 합집합이라 다른 시기와 조합 불필요)
        return { ...d, stages: d.stages.includes("my_child") ? [] : ["my_child"] };
      }
      const without = d.stages.filter((s) => s !== "my_child");
      return {
        ...d,
        stages: without.includes(v)
          ? without.filter((s) => s !== v)
          : [...without, v],
      };
    });
  }
  function toggleType(v: string) {
    setDraft((d) => ({
      ...d,
      types: d.types.includes(v)
        ? d.types.filter((t) => t !== v)
        : [...d.types, v],
    }));
  }

  return (
    <div
      className="fixed inset-0 z-[70]"
      role="dialog"
      aria-modal="true"
      aria-label="필터"
    >
      {/* 딤 배경 */}
      <button
        type="button"
        aria-label="닫기"
        onClick={onClose}
        className="absolute inset-0 bg-black/40"
      />
      {/* 시트 */}
      <div className="absolute inset-x-0 bottom-0 flex max-h-[78vh] flex-col rounded-t-3xl bg-white">
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-slate-200" aria-hidden />
        <div className="flex-1 overflow-y-auto px-5 pb-3 pt-3">
          {/* 시기 — 다중선택 */}
          <SheetSection label="시기" hint="여러 개 선택할 수 있어요">
            {hasChildren && (
              <SheetChip
                active={draft.stages.includes("my_child")}
                onClick={() => toggleStage("my_child")}
              >
                ♥ 내 아이
              </SheetChip>
            )}
            {ACTIVE_STAGE_CATEGORIES.map((s) => (
              <SheetChip
                key={s}
                active={draft.stages.includes(s)}
                onClick={() => toggleStage(s)}
              >
                {STAGE_LABELS[s]}
              </SheetChip>
            ))}
          </SheetSection>

          {/* 유형 — 다중선택 */}
          <SheetSection label="유형" hint="여러 개 선택할 수 있어요">
            {ACTIVE_TYPE_TAGS.map((t) => (
              <SheetChip
                key={t}
                active={draft.types.includes(t)}
                onClick={() => toggleType(t)}
              >
                {TYPE_LABELS[t]}
              </SheetChip>
            ))}
          </SheetSection>

          {/* 주제 — 단일 */}
          <SheetSection label="주제">
            <SheetChip
              active={draft.topic === "all"}
              onClick={() => setDraft((d) => ({ ...d, topic: "all" }))}
            >
              전체
            </SheetChip>
            {ACTIVE_TOPIC_CATEGORIES.map((t) => (
              <SheetChip
                key={t}
                active={draft.topic === t}
                onClick={() => setDraft((d) => ({ ...d, topic: t }))}
              >
                {TOPIC_LABELS[t]}
              </SheetChip>
            ))}
          </SheetSection>

          {/* 오늘 등록 */}
          <SheetSection label="기간">
            <SheetChip
              active={draft.today}
              onClick={() => setDraft((d) => ({ ...d, today: !d.today }))}
            >
              오늘 등록만
            </SheetChip>
          </SheetSection>
        </div>

        {/* 하단 고정 CTA */}
        <div className="flex shrink-0 items-center gap-3 border-t border-slate-100 px-5 pb-[calc(env(safe-area-inset-bottom)+14px)] pt-3">
          <button
            type="button"
            onClick={() =>
              setDraft((d) => ({
                ...d,
                stages: [],
                types: [],
                topic: "all",
                today: false,
              }))
            }
            className="shrink-0 px-2 py-2 text-xs font-bold text-slate-400"
          >
            초기화
          </button>
          <button
            type="button"
            disabled={count === 0}
            onClick={() => onApply(draft)}
            className={`flex-1 rounded-2xl py-3.5 text-sm font-bold text-white transition ${
              count === 0 ? "bg-slate-300" : "bg-accent hover:bg-accent-deep"
            }`}
          >
            {count === 0 ? "조건을 하나 풀어보세요" : `${count}건 보기`}
          </button>
        </div>
      </div>
    </div>
  );
}

function SheetSection({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mb-5">
      <p className="mb-2 flex items-baseline gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
          {label}
        </span>
        {hint && <span className="text-xs text-slate-300">{hint}</span>}
      </p>
      <div className="flex flex-wrap gap-1.5">{children}</div>
    </div>
  );
}

function SheetChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3.5 py-2 text-xs font-bold transition ${
        active
          ? "bg-cocoa text-white"
          : "bg-slate-50 text-slate-600 ring-1 ring-slate-200"
      }`}
    >
      {children}
    </button>
  );
}
