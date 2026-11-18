"use client";

// ============================================
// /go 클릭·방문 측정 — 기존 track() → /api/track 그대로(새 테이블·마이그레이션 없음, C332)
//   go_view  {week}                     페이지 로드당 1회(허브 방문 수 = 프로필 링크 클릭의 하한)
//   go_click {week, slot, slug}         [data-go-slot] 링크 클릭(capture 단계 — 이동 전에 sendBeacon)
// track()이 surface 를 자동으로 붙인다. 이벤트 Referer = /go?utm_source=ig&utm_medium=bio… 라
// 프로필 링크발 귀속도 그대로 남는다.
// ============================================

import { useEffect } from "react";
import { track } from "@/modules/analytics/service";

export function GoTracker({ week }: { week: string }) {
  useEffect(() => {
    track("go_view", { week });
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[data-go-slot]") as HTMLAnchorElement | null;
      if (!a) return;
      track("go_click", {
        week,
        slot: a.dataset.goSlot ?? "",
        slug: a.dataset.goSlug ?? "",
      });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [week]);
  return null;
}
