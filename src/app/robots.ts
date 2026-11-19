import type { MetadataRoute } from "next";

// 검색엔진 크롤링 가이드
// - 공개 페이지(메인, 카드 상세, 아카이브)는 모두 인덱싱 허용
// - 개인화/관리/인증 페이지는 차단 (사용자별 데이터 노출 방지 + 크롤러 낭비 방지)
// 결과물: https://umbba-radar.com/robots.txt
// - 네이버 수집 로봇(Yeti)은 이름을 따로 적어 둔다 — 규칙은 '*'와 같다(한 곳만 고치면 어긋나므로 같은 배열을 쓴다).
//   로봇은 자기 이름 묶음이 있으면 그 묶음만 읽는다.
const DISALLOW = [
  "/admin",
  "/admin/",
  "/api/",
  "/auth/",
  "/signup",
  "/signup/",
  "/login",
  "/login/",
  "/me",
  "/my",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "Yeti",
        allow: "/",
        disallow: DISALLOW,
      },
      {
        userAgent: "*",
        allow: "/",
        disallow: DISALLOW,
      },
    ],
    sitemap: "https://umbba-radar.com/sitemap.xml",
    host: "https://umbba-radar.com",
  };
}
