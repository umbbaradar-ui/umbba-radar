// ============================================
// 홈(/) 로딩 스켈레톤 — (home) 라우트 그룹 안에만 둔다.
// (web) 루트에 두면 모든 하위 페이지가 Suspense 경계 안에서 렌더돼, 응답 헤더(200)가
// 먼저 나간 뒤 notFound() 가 실행된다 → /guide/없는slug·/post/없는id 가 404 대신 200(soft 404).
// 상세 페이지(post/[id]·guide/[slug])에는 loading.tsx 를 두지 않는다.
// ============================================

import { PostCardSkeletonGrid } from "@/modules/content/ui/PostCardSkeleton";

export default function HomeLoading() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-6">
      <header className="mb-5">
        <div className="skeleton h-5 w-40 rounded" />
        <div className="skeleton mt-2 h-3 w-56 rounded" />
      </header>

      <div className="mb-6 space-y-3">
        <div className="flex gap-1.5 overflow-hidden">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="skeleton h-7 w-16 shrink-0 rounded-full" />
          ))}
        </div>
        <div className="flex gap-1.5 overflow-hidden">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="skeleton h-7 w-14 shrink-0 rounded-full" />
          ))}
        </div>
      </div>

      <PostCardSkeletonGrid count={8} />
    </main>
  );
}
