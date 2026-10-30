"use client";

// ============================================
// 카드 상세 페이지 마운트 시 card_click 이벤트 기록
// PostCard를 클라이언트 컴포넌트로 만들지 않고 트래킹하는 트릭
// 유입 꼬리표: URL 의 ?ref= 값(공유 버튼 = share, 공구 채널 등 직접 붙인 값)을 properties.ref 로 남긴다 (2026-10-31)
//   페이지는 ISR(revalidate)이라 서버에서 searchParams 를 읽지 않고 클라이언트에서 읽는다.
// ============================================

import { useEffect } from "react";
import { track } from "../service";

/** ref 값 정리 — 영숫자·_·- 만, 32자. 그 외는 버린다(임의 문자열 저장 방지) */
export function sanitizeRef(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const v = raw.trim().toLowerCase().slice(0, 32);
  return /^[a-z0-9_-]+$/.test(v) ? v : null;
}

export function CardClickTracker({ postId }: { postId: string }) {
  useEffect(() => {
    let ref: string | null = null;
    try {
      ref = sanitizeRef(new URLSearchParams(window.location.search).get("ref"));
    } catch {
      ref = null;
    }
    track("card_click", ref ? { post_id: postId, ref } : { post_id: postId });
  }, [postId]);

  return null;
}
