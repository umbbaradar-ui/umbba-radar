"use client";

// ============================================
// 내 레이더 — 3탭 UI (관심 / 신청함 / 과거)
//
// - 관심: published 카드 중 사용자가 관심 표시
// - 신청함: published 카드 중 사용자가 신청 표시 (격려 카피)
// - 과거: expired 카드 중 사용자가 관심/신청 표시했던 것 (월별 그룹핑)
//
// 로그인: 서버에서 받은 statusMap 사용
// 비로그인: localStorage statusMap (subscribe로 실시간 동기화)
// ============================================

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Post } from "@/shared/types/post";
import { PostCard } from "@/modules/content/ui/PostCard";
import { BearFace } from "@/shared/ui/Logo";
import { BearPoseImage, type BearPose } from "@/shared/ui/Icon3D";
import {
  listUserPostStatuses,
  subscribe,
  type UserPostStatusValue,
} from "../service";

type Tab = "interested" | "applied" | "past";

interface Props {
  /** 발행 중인 카드 — 관심·신청 탭 대상 */
  activePosts: Post[];
  /** 마감된 카드 — 과거 탭 대상 */
  expiredPosts: Post[];
  loggedIn?: boolean;
  initialStatusMap?: Record<string, UserPostStatusValue>;
}

export function MyRadarTabs({
  activePosts,
  expiredPosts,
  loggedIn,
  initialStatusMap,
}: Props) {
  // '전체' 화면 내 현황(관심·신청함·곧 마감)에서 ?tab= 으로 들어오면 그 탭부터
  const searchParams = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => {
    const t = searchParams.get("tab");
    return t === "applied" || t === "past" ? t : "interested";
  });
  const [statusMap, setStatusMap] = useState<
    Record<string, UserPostStatusValue>
  >(initialStatusMap ?? {});
  const [hydrated, setHydrated] = useState(Boolean(loggedIn));


  useEffect(() => {
    if (loggedIn) {
      setHydrated(true);
      return;
    }
    setStatusMap(listUserPostStatuses());
    setHydrated(true);
    const unsub = subscribe(() => setStatusMap(listUserPostStatuses()));
    return unsub;
  }, [loggedIn]);

  // 탭별 카운트
  const interestedCount = useMemo(
    () => activePosts.filter((p) => statusMap[p.id] === "interested").length,
    [activePosts, statusMap]
  );
  const appliedCount = useMemo(
    () => activePosts.filter((p) => statusMap[p.id] === "applied").length,
    [activePosts, statusMap]
  );
  const pastCount = useMemo(
    () =>
      expiredPosts.filter(
        (p) => statusMap[p.id] === "interested" || statusMap[p.id] === "applied"
      ).length,
    [expiredPosts, statusMap]
  );

  // 탭별 표시 카드
  const interestedPosts = useMemo(
    () => activePosts.filter((p) => statusMap[p.id] === "interested"),
    [activePosts, statusMap]
  );
  const appliedPosts = useMemo(
    () => activePosts.filter((p) => statusMap[p.id] === "applied"),
    [activePosts, statusMap]
  );

  // 과거 — 월별 그룹핑
  const pastByMonth = useMemo(() => {
    const filtered = expiredPosts.filter(
      (p) => statusMap[p.id] === "interested" || statusMap[p.id] === "applied"
    );
    const groups = new Map<string, Post[]>();
    for (const p of filtered) {
      // 마감일 기준 월 (없으면 created_at)
      const ref = p.deadline ?? p.created_at;
      const d = new Date(ref);
      const key = `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(p);
    }
    return Array.from(groups.entries()).sort((a, b) =>
      b[0].localeCompare(a[0])
    );
  }, [expiredPosts, statusMap]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6">
      <header className="mb-5">
        <h1 className="flex items-center gap-2 text-[22px] tracking-tight text-cocoa">
          <BearFace size={30} /> 내 레이더
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          {loggedIn
            ? "계정에 저장돼요 · 다른 기기에서도 동일하게 보입니다."
            : "이 기기에만 저장돼요 · 로그인하면 모든 기기에서 동기화됩니다."}
        </p>
      </header>

      <div className="mb-5 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <TabButton
          active={tab === "interested"}
          onClick={() => setTab("interested")}
          label="관심"
          count={hydrated ? interestedCount : null}
        />
        <TabButton
          active={tab === "applied"}
          onClick={() => setTab("applied")}
          label="신청함"
          count={hydrated ? appliedCount : null}
        />
        <TabButton
          active={tab === "past"}
          onClick={() => setTab("past")}
          label="과거 레이더"
          count={hydrated ? pastCount : null}
        />
      </div>

      {!hydrated ? (
        <p className="py-20 text-center text-sm text-slate-400">불러오는 중…</p>
      ) : tab === "interested" ? (
        <InterestedView posts={interestedPosts} />
      ) : tab === "applied" ? (
        <AppliedView posts={appliedPosts} />
      ) : (
        <PastView byMonth={pastByMonth} statusMap={statusMap} />
      )}
    </main>
  );
}

// ============================================
// 관심 탭
// ============================================
function InterestedView({ posts }: { posts: Post[] }) {
  if (posts.length === 0) {
    return (
      <EmptyState
        pose="point"
        title="찜한 카드가 아직 없어요"
        description="마음에 드는 카드에 '관심'을 누르면 마감 임박 시 알림으로 알려드려요."
      />
    );
  }
  return (
    <>
      <NoticeBar
        tone="amber"
        text="찜한 카드 · 마감 임박 시 알림으로 알려드려요"
      />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {posts.map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
      </div>
    </>
  );
}

// ============================================
// 신청함 탭
// ============================================
function AppliedView({ posts }: { posts: Post[] }) {
  if (posts.length === 0) {
    return (
      <EmptyState
        pose="receipt"
        title="신청한 카드가 아직 없어요"
        description="신청 완료한 카드를 '신청함'으로 표시하면 여기서 모아볼 수 있어요."
      />
    );
  }
  return (
    <>
      <NoticeBar tone="rose" text="신청 완료! 좋은 결과를 바라요 ♥" />
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {posts.map((post) => (
          <PostCard key={post.id} post={post} />
        ))}
      </div>
    </>
  );
}

// ============================================
// 과거 레이더 탭 — 월별 그룹핑
// ============================================
function PastView({
  byMonth,
  statusMap,
}: {
  byMonth: Array<[string, Post[]]>;
  statusMap: Record<string, UserPostStatusValue>;
}) {
  if (byMonth.length === 0) {
    return (
      <EmptyState
        pose="calendar"
        title="과거 신청·관심 이력이 없어요"
        description="마감된 카드 중 관심·신청 표시했던 것이 월별로 정리됩니다."
      />
    );
  }
  return (
    <div className="space-y-6">
      {byMonth.map(([month, posts]) => (
        <section key={month}>
          <h2 className="mb-2 text-sm font-bold text-slate-700">
            {month}
            <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-500">
              {posts.length}건
            </span>
          </h2>
          <ul className="space-y-1.5">
            {posts.map((p) => (
              <li key={p.id}>
                {/* 만료 카드는 상세(/post/[id])가 published만 서빙 → 404.
                    과거 카드는 원문(인스타/블로그) source_url로 바로 연결. */}
                <a
                  href={p.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white px-3 py-2.5 transition hover:bg-slate-50"
                >
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                      statusMap[p.id] === "applied"
                        ? "bg-rose-100 text-rose-700"
                        : "bg-amber-100 text-amber-700"
                    }`}
                  >
                    {statusMap[p.id] === "applied" ? "신청" : "관심"}
                  </span>
                  <div className="min-w-0 flex-1">
                    {p.brand_name && (
                      <p className="truncate text-xs text-rose-600">
                        {p.brand_name}
                      </p>
                    )}
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {p.title}
                    </p>
                  </div>
                  {/* 외부 원문으로 이동함을 알리는 표시 */}
                  <span aria-hidden className="shrink-0 text-sm text-slate-300">
                    ↗
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ============================================
// 공통 컴포넌트
// ============================================
function TabButton({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: number | null;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold transition ${
        active
          ? "bg-accent text-white"
          : "bg-white text-slate-600 shadow-soft hover:bg-slate-100"
      }`}
    >
      {label}
      {count !== null && count > 0 && (
        <span
          className={`rounded-full px-1.5 py-0.5 text-xs ${
            active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
          }`}
        >
          {count}
        </span>
      )}
    </button>
  );
}

function NoticeBar({
  tone,
  text,
}: {
  tone: "amber" | "rose";
  text: string;
}) {
  const toneClass =
    tone === "amber"
      ? "bg-cream text-[#7A5418]"
      : "bg-blush text-rose-800";
  return (
    <div
      className={`mb-4 rounded-xl px-3.5 py-2.5 text-xs font-medium ${toneClass}`}
    >
      {text}
    </div>
  );
}

function EmptyState({
  pose,
  title,
  description,
}: {
  pose: BearPose;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-[22px] bg-white px-6 pb-7 pt-5 text-center shadow-soft">
      <BearPoseImage pose={pose} height={132} className="mx-auto mb-2" />
      <p className="font-round text-[15px] text-cocoa">{title}</p>
      <p className="mt-1 text-xs text-slate-500">{description}</p>
    </div>
  );
}
