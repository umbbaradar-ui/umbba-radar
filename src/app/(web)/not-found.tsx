// ============================================
// (web) 404 — /post/[id]·/guide/[slug] 등에서 notFound() 가 던져질 때
// 기본 Next 404(영문 한 줄) 대신 웹 레이아웃(상단·하단 내비) 안에서 다음 행동을 보여준다.
// 잘린 공유 링크·삭제된 카드로 들어온 사람을 홈/탐색으로 되돌리는 것이 목적.
// 상태 코드는 404 그대로(검색엔진은 색인하지 않음).
// ============================================

import Link from "next/link";

export default function WebNotFound() {
  return (
    <main className="mx-auto max-w-md px-5 py-16 text-center">
      <h1 className="text-lg font-extrabold tracking-tight text-slate-900">
        찾는 페이지가 없어요
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-500">
        카드가 내려갔거나 주소가 잘렸을 수 있어요.
        <br />
        지금 진행 중인 혜택은 아래에서 볼 수 있어요.
      </p>
      <div className="mt-6 space-y-2">
        <Link
          href="/explore"
          className="block rounded-xl bg-slate-900 px-4 py-3 text-sm font-bold text-white transition hover:bg-slate-800"
        >
          진행 중인 혜택 보기 →
        </Link>
        <Link
          href="/archive"
          className="block rounded-xl bg-white px-4 py-3 text-sm font-bold text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-50"
        >
          지난 이벤트 보기
        </Link>
        <Link
          href="/guide"
          className="block rounded-xl bg-white px-4 py-3 text-sm font-bold text-slate-700 ring-1 ring-slate-200 transition hover:bg-slate-50"
        >
          시기별 가이드 보기
        </Link>
      </div>
    </main>
  );
}
