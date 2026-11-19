"use client";

// ============================================
// 출산 준비물(/guide/birth-prep-list)로 가는 내부 링크 클릭 측정 — prep_inlink_click
//
// 제휴 카드(C214)는 birth-prep-list 한 편에만 있어서, 그 편으로 들어오는 유입이 곧 카드 노출이다.
// 어느 출발점(가이드 slug·home·explore)의 어느 자리(본문·함께 볼 가이드·홈 막달 줄)에서
// 넘어왔는지 센다. 링크 마크업(원고 생성물·next/link)은 건드리지 않고 문서 클릭을 위임으로 본다.
//
// payload: { from, zone }  — track()이 surface 를 자동으로 붙인다(/api/track 규칙 ^[a-z0-9_]+$·2KB 안).
//   from = 출발 slug(가이드) 또는 "home" · "explore"
//   zone = 가장 가까운 [data-track-zone] 값(guide_body · guide_related · home_prep · explore_stage), 없으면 "other"
// birth-prep-list 페이지 자신에서는 세지 않는다.
//
// 제휴 체크 카드가 있는 나머지 편(before-birth-todo·weaning-start·daycare-entry-prep, 0003·0004)으로 가는
// 내부 링크는 같은 형식에 목적지를 더해 card_inlink_click 으로 센다(C307) — { from, zone, to }.
// prep_inlink_click 은 목적지가 birth-prep-list 하나라는 전제(C252 기준선 SQL)를 그대로 지킨다.
// ============================================

import { useEffect } from "react";
import { track } from "@/modules/analytics/service";

export const PREP_SLUG = "birth-prep-list";
export const PREP_PATH = `/guide/${PREP_SLUG}`;
/** 제휴 체크 카드가 있는 나머지 편 — 이 편으로 가는 링크는 card_inlink_click { from, zone, to } */
export const CARD_INLINK_SLUGS = ["before-birth-todo", "weaning-start", "daycare-entry-prep"] as const;

export function PrepInlinkTracker({ fromSlug }: { fromSlug: string }) {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      const a = target?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a) return;
      let path: string;
      try {
        const u = new URL(a.href, window.location.href);
        if (u.origin !== window.location.origin) return;
        path = u.pathname.replace(/\/+$/, "");
      } catch {
        return;
      }
      const zoneEl = a.closest("[data-track-zone]") as HTMLElement | null;
      const zone = zoneEl?.dataset.trackZone ?? "other";
      if (path === PREP_PATH) {
        if (fromSlug === PREP_SLUG) return;
        track("prep_inlink_click", { from: fromSlug, zone });
        return;
      }
      const to = path.startsWith("/guide/") ? path.slice("/guide/".length) : "";
      if (to === fromSlug) return;
      if (!(CARD_INLINK_SLUGS as readonly string[]).includes(to)) return;
      track("card_inlink_click", { from: fromSlug, zone, to });
    };
    // capture 단계 — next/link 가 이동을 시작하기 전에 잡는다(track 은 sendBeacon 우선이라 이동 중에도 전송).
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [fromSlug]);
  return null;
}
