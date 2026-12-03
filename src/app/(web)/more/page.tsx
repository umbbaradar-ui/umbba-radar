// ============================================
// 전체 — /more  (2026-12-03 디자인 개편: 하단 '더보기' 시트 → '전체' 탭 화면)
//
// 예전 더보기 시트 항목은 하나도 빠지지 않고 이 화면에 있다:
//   알림 모아보기(바로가기 '알림함') · 푸시 알림 설정(설정) · 사용법 다시보기(바로가기 '사용법')
//   · 홈 화면에 추가(바로가기 '앱 설치', 설치돼 있으면 숨김) · 지난 이벤트(바로가기)
//   · 내 정보 수정(설정 '아이 정보 수정', 내 카드 '아이 정보') · 업체·브랜드 문의 · 광고·제휴 안내
//   · 이용약관 · 개인정보처리방침 · 로그인/로그아웃(맨 아래 줄 + 내 카드)
// 구성(위→아래): 내 카드 → 내 현황 3칸 → 바로가기 8칸 → 이벤트 제보 → 설정 → 약관 줄.
// 가이드 진입은 넣지 않는다(GUIDE_UI_ENTRY_HIDDEN, 12/1 결정).
// ============================================

import type { Metadata } from "next";
import { listPosts } from "@/modules/content/service";
import { getUserStatusMap } from "@/modules/personalization/service-server";
import { getCurrentUser } from "@/modules/user/service";
import { getUserChildren } from "@/modules/user/service-server";
import { MoreView } from "./_components/MoreView";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "메뉴 | 엄빠레이더",
  robots: { index: false, follow: true },
};

export default async function MorePage() {
  const user = await getCurrentUser();
  const [posts, statusMap, children] = await Promise.all([
    listPosts(),
    user ? getUserStatusMap() : Promise.resolve({}),
    user ? getUserChildren() : Promise.resolve([]),
  ]);

  // 내 현황 계산에 필요한 최소 필드만 클라이언트로 (카드 본문은 안 보냄)
  const activeLite = posts.map((p) => ({
    id: p.id,
    deadline: p.deadline,
    deadline_unknown: p.deadline_unknown,
  }));

  return (
    <MoreView
      loggedIn={Boolean(user)}
      userName={user?.name ?? null}
      kids={children.map((c) => ({
        birth_date: c.birth_date,
        nickname: c.nickname,
      }))}
      activeLite={activeLite}
      serverStatusMap={statusMap}
    />
  );
}
