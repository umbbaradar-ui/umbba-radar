"use client";

// ============================================
// 진입 page_view — 세션당 1회 (C545, 0011). 아무것도 그리지 않는다(화면 변화 0).
// (web) 레이아웃에 1개. /guide/*·/post/*·/·/explore 어디서 들어와도 세션 첫 페이지에서 1행.
// ============================================

import { useEffect } from "react";
import { trackPageViewOnce } from "@/modules/analytics/service";

export function FirstTouch() {
  useEffect(() => {
    trackPageViewOnce();
  }, []);
  return null;
}
