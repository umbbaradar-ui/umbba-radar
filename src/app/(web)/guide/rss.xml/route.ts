import { GUIDE_SITE_URL, guideModifiedAt } from "@/modules/guide/constants";
import { listGuides } from "@/modules/guide/service";

// 가이드 RSS 2.0 — 네이버 서치어드바이저 'RSS 제출'용 (수집 경로를 사이트맵 하나 → 둘로)
// 결과물: https://umbba-radar.com/guide/rss.xml
// - 가이드 전부(최근 수정 순, 상한 100편). pubDate = 실제 수정일(최종 확인일·수정일 중 늦은 날, KST 자정) — 빌드 시각을 쓰지 않는다.
// - 링크는 canonical 그대로(utm 없음) — 검색 결과 URL이 갈라지지 않게.
// - 가이드는 코드에 들어 있는 정적 글이라 빌드 때 한 번 만든다.

export const dynamic = "force-static";

const FEED_URL = `${GUIDE_SITE_URL}/guide/rss.xml`;
// 50편으로 자르면 58편 중 10-08 확인분 8편이 slug 순으로 잘려 나갔다(제휴 카드 weaning-start 포함, C320 시험).
// 편 수가 적은 동안은 전부 싣는다 — 상한은 피드 크기 보호용.
const MAX_ITEMS = 100;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** "2026-11-13" → "Fri, 13 Nov 2026 00:00:00 +0900" (RFC 822, KST 자정) */
function rfc822Kst(ymd: string): string {
  const [y, m, d] = ymd.split("-").map((v) => Number.parseInt(v, 10));
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS[dow]}, ${String(d).padStart(2, "0")} ${MONTHS[m - 1]} ${y} 00:00:00 +0900`;
}

export function GET() {
  const items = listGuides()
    .map((g) => ({ g, modified: guideModifiedAt(g) }))
    // 최근 수정 순, 같은 날이면 slug 순(빌드마다 순서 고정)
    .sort((a, b) => b.modified.localeCompare(a.modified) || a.g.slug.localeCompare(b.g.slug))
    .slice(0, MAX_ITEMS);

  const lastBuild = items[0]?.modified;
  const body = items
    .map(({ g, modified }) => {
      const url = `${GUIDE_SITE_URL}/guide/${g.slug}`;
      return [
        "    <item>",
        `      <title>${escapeXml(g.title)}</title>`,
        `      <link>${url}</link>`,
        `      <guid isPermaLink="true">${url}</guid>`,
        `      <description>${escapeXml(g.description)}</description>`,
        `      <pubDate>${rfc822Kst(modified)}</pubDate>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>엄빠레이더 시기별 가이드</title>",
    `    <link>${GUIDE_SITE_URL}/guide</link>`,
    "    <description>임신·출산·육아 시기별 지원금·검진·준비물을 공식 출처로 정리한 가이드</description>",
    "    <language>ko</language>",
    lastBuild ? `    <lastBuildDate>${rfc822Kst(lastBuild)}</lastBuildDate>` : "",
    `    <atom:link href="${FEED_URL}" rel="self" type="application/rss+xml"/>`,
    body,
    "  </channel>",
    "</rss>",
    "",
  ]
    .filter((line) => line !== "")
    .join("\n");

  return new Response(xml, {
    headers: { "Content-Type": "application/rss+xml; charset=utf-8" },
  });
}
