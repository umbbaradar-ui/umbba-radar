# 엄빠레이더 — 모듈 오너십 매트릭스

> 작업 요청 시 정확한 "담당자"로 라우팅하기 위한 가이드.
> 모든 담당자는 가상 역할(virtual role)임 — 1인 사업자 + Claude 협업 기준.
> 사용자가 "프론트 담당자에게 ○○ 부탁해" 같이 요청하면, Claude가 해당 담당자 시점에서
> 책임·범위·관련 파일을 즉시 식별하고 작업.

## 한눈에 보기 (담당자 ↔ 모듈 매핑)

| 담당자 (역할) | 책임 영역 | 핵심 폴더 | 주요 외부 의존 |
|---|---|---|---|
| 🎨 **FRONT** | 카드 UI·필터·페이지 레이아웃 | `src/modules/content`, `src/modules/discovery`, `src/app/(web)` | Tailwind, ViewTransition |
| 🛠️ **CURATOR** | 카드 생성·승인·관리자 페이지 | `src/modules/curation`, `src/app/admin` | Supabase Storage, Gemini Vision |
| 🤖 **INGEST** | 자동 수집 cron + AI 정규화 | `src/modules/ingestion`, `src/app/api/cron` | Naver Search API, Gemini Flash |
| 🔐 **AUTH** | 회원가입·로그인·세션·온보딩 | `src/modules/user`, `src/app/(web)/login`, `signup`, `proxy.ts` | Supabase Auth, OAuth |
| 👶 **PROFILE** | 자녀 정보·맞춤 추천·내것 페이지 | `src/modules/personalization`, `src/app/(web)/me`, `my` | children DB |
| 📊 **ANALYTICS** | 이벤트 트래킹·통계 대시보드 | `src/modules/analytics`, `src/app/admin/(private)/stats` | events 테이블 |
| 💰 **ADS** | 광고 슬롯·수익화 | `src/modules/advertising`, `src/modules/monetization` | (미구현, 향후) |
| 🔔 **PUSH** | 푸시 알림 인프라 | `src/modules/notification`, `public/sw.js` | Web Push API, VAPID (Stage 2) |
| 🐻 **BRAND** | 마스코트·로고·스플래시·도메인·자산 | `src/shared/ui/Logo.tsx`, `src/app/*.png`, `src/app/(web)/_components/SplashScreen` | Cloudflare, Vercel |
| 🏗️ **INFRA** | DB 스키마·환경변수·배포·proxy | `supabase/migrations`, `next.config.ts`, `vercel.json`, `proxy.ts` | Supabase, Vercel, Cloudflare |
| 📱 **PWA** | 앱 설치·SW·매니페스트·아이콘 | `src/modules/user/ui/InstallActions`, `public/sw.js`, `src/app/manifest.ts` | Web Manifest, Service Worker |
| 🎁 **TOSS** | 토스 미니앱 별도 프로젝트 | `umbba-radar-toss/` (별도 폴더) | @apps-in-toss/web-framework |

---

## 🎨 FRONT — 카드·필터·페이지 UI

**책임**: 사용자가 보는 화면 (메인 그리드, 카드 디자인, 상세 페이지, 필터). 디자인 시스템 톤 유지.

**Owns**:
- `src/modules/content/` — PostCard, PostCardSkeleton, ContentService
- `src/modules/discovery/` — HomeView(2존 홈), ExploreView(탐색), FilterBar·DiscoveryView(구 홈, 레거시), filterPosts, sortPosts
- `src/app/(web)/(home)/page.tsx` — 홈 (마이레이더+추천 2존, 구 필터 URL은 /explore 리다이렉트)
- `src/app/(web)/explore/page.tsx` — 전체 탐색 (검색+바텀시트 필터+그리드)
- `src/app/(web)/test/page.tsx` — 홈 미리보기 (로그인 상태 스위처)
- `src/app/(web)/post/[id]/page.tsx` — 카드 상세
- `src/app/(web)/(home)/loading.tsx`, `explore/loading.tsx`, `archive/loading.tsx`, `my/loading.tsx` — 스켈레톤 (`(web)` 루트·상세 post·guide 에는 두지 않음: notFound() 404 상태 코드 보존)
- `src/app/(web)/not-found.tsx` — 웹 레이아웃 안 404 화면
- `src/app/(web)/_components/SplashScreen.tsx` — (BRAND과 공유)
- `src/app/(web)/_components/BottomTabNav.tsx` — 하단 탭
- `src/app/(web)/layout.tsx` — 네비·푸터 레이아웃

**Doesn't own**:
- 인증 UI(LoginForm 등) → AUTH
- 광고 슬롯 → ADS
- 관리자 페이지 → CURATOR

**주요 결정 기록**:
- 이미지 비율: `aspect-[4/5]` (인스타 portrait 표준, 2026-05-24)
- 컨테이너: `max-w-6xl px-4`
- 카드 텍스트 영역 분리 (이미지 위 오버레이 X)
- "본문(post.body)"은 리스트에서 미노출, NEW 배지로 3일 이내 표시
- 2026-07 홈 개편: 홈=마이레이더(개인화 4섹션)+엄빠레이더 추천(3섹션) 2존, 전체 그리드·검색·필터는 /explore 분리. 필터는 바텀시트(시기·유형 다중선택+N건 보기 CTA), 전 필터 상태 URL 동기화. 홈 데이터는 전량 로드+인메모리(발행 1,000건 도달 시 섹션별 쿼리 분리)
- 2026-08-13 카드 노출 누락 제로: `selectPublishedPosts` limit 300 스톱갭 제거 → 페이지 루프(1,000행/회)로 노출 대상 발행 카드 전량 로드. Supabase 기본 Max Rows(1,000)에 조용히 잘리던 91건 복구. limit 옵션은 명시 시에만 적용(사이트맵 등)
- deadline_unknown 배지 워딩 = "마감미정" (상시모집 오독 방지, 2026-07-26). 컴팩트 카드에선 "~D-n 추정"
- 키워드 레일은 프리셋 큐레이션(개인 키워드 등록·알림은 user_keywords 마이그레이션과 함께 후속)
- 2026-09-12 홈 ⭐추천 픽 = **앞 2장 육아 + 뒤 2장 리빙**: 육아는 기저귀·위생/외출·이동/수유·이유식/완구·교구 품목 우선·최신순, 리빙은 침구·가구/리빙·가전 우선(최신 아니어도 됨). 버킷 정렬 pinned→우선품목→마감여유(D-4+)→최신, 부족분은 반대 버킷이 채워 항상 4장. 리빙 선반은 추천 픽의 리빙 2장 제외
- 2026-09-12 시기 허브(`StageHub`) 검색바 바로 아래에도 노출(맨 아래 7번과 같은 컴포넌트, 튜토리얼 앵커는 위쪽). 모바일은 한 줄 6칸 컴팩트(아이콘+라벨, 건수 생략, 💛만) — 두 줄 136px → 49px. md 이상은 건수 표시 유지. 6칸 = 시기 5 + **🏠 리빙**(전연령 칸 대체, `/explore?topic=living`) — 리빙=전연령 단독·육아 전연령 단독 0건이라 두 집합이 같아 잃는 카드 없음. 영아/유아 겹침(62%)은 안전 마진 룰의 의도된 결과로 유지 결정(2026-09-12)
- 2026-09-12 **시기 필터 = 정확 매칭**: `/explore?stage=`·`filterPosts` 가 "그 시기 OR 전연령"으로 걸러 홈 허브 칩(임신중 21건)과 탐색 결과(107건)가 어긋났다 — 리빙이 전부 전연령이라 모든 시기 필터에 얹힘. 전연령은 "전연령" 칩·리빙 탭에서 따로. "내 아이"(my_child)·브리핑 "우리 아이 맞춤 N건"은 내 시기 OR 전연령 유지(마감 레이더와 같은 모집단) — 대신 탐색에서 **2섹션**(💛 우리 아이 시기 맞춤 N건 → 👨‍👩‍👧 전연령 신청 가능 상품도 확인하세요 N건, `SectionDivider` col-span-full). dev 전용 검수 파라미터 `/explore?preview=parent`(로그인+영아·유아 강제)

---

## 🛠️ CURATOR — 카드 큐레이션·관리자

**책임**: 카드 등록·수정·삭제·승인. AI 자동 추출 (이미지·URL → 메타). 관리자 페이지.

**Owns**:
- `src/modules/curation/` — actions, repository, ai-extract-actions, PostForm·PostFormWithAI·AIExtractPanel, ImageUploadField
- `src/app/admin/(private)/` — 관리자 페이지 전체
  - `/admin` — 카드 목록·승인·삭제
  - `/admin/new` — 새 카드 작성 (AI 추출 포함)
  - `/admin/[id]/edit` — 수정
  - `/admin/queue` — pending 큐 검토
- `src/app/admin/(auth)/login` — 관리자 로그인 (별도 비밀번호)
- `src/app/admin/(private)/layout.tsx` — 어드민 레이아웃

**Doesn't own**:
- 사용자 인증 → AUTH
- 통계 대시보드 → ANALYTICS
- 자동 수집 (cron) → INGEST (하지만 결과물은 CURATOR pending 큐로 들어옴)

**주요 결정 기록**:
- 모든 외부 입력(자동수집·제보)은 `status=pending`으로 진입 (2026-08-29부터 2차 AI 검수 pass 고점수는 조건부 자동 발행 — 아래 결정 참조, 그 외는 관리자 검수 후 `published`)
- AI 추출 결과도 `pending` 자동 설정 → 검수 강제
- 이미지 업로드: Supabase Storage `card-images` 버킷
- AI 추출은 Gemini 2.0 Flash multimodal (Vision)
- 2026-08-13 어드민 메인 간소화: 초기 로드는 활성(초안·승인대기·발행) 카드만, 마감 카드(2,000건+)는 "마감" 탭 진입 시 100건씩 지연 로드(`loadExpiredPostsAction`). 헤더·탭 카운트는 `count=exact` 쿼리(Supabase 1,000행 상한에 걸려 "전체 1,000건 고정"으로 보이던 버그 수정). 마감 카드는 수기 검수 대상 아님 — 아카이브 열람용
- 2026-08-13 품목 카테고리(item_categories, migration 022) 도입: "무엇을 주는가" axis 12종(clothing~etc, `ItemCategory`). 등록 시 AI 분류가 자동 부여(보통 1개·최대 2개) — 지금은 데이터 축적 선행, 공개 UI 노출(필터·묶음·추천)은 데이터 쌓인 뒤 후속. 분류체계 변경 시 RULES.md·bd_local.py·vision-extractor 프롬프트 동기화 필수. 값 검증은 `sanitizeItemCategories` 화이트리스트
- 2026-09-12 **리빙 택소노미 불변식** (docs/WORKLOG-2026-09-12-LIVING-TAXONOMY.md, migration 024): 리빙(topic=living)은 ① 시기 `['all_ages']` 단독(다른 시기와 섞지 않음) ② 품목은 12종 중 리빙 5종(스킨·목욕/침구·가구/리빙·가전/식품·건강/기타)만 — 같은 키를 육아와 공유하되 topic 으로 갈라 읽는다. 단일 진실 원천 `enforceTopicTaxonomy()`(post.ts)를 어드민 폼·분류·검수·수집 모든 쓰기 경로가 거침. 검수(review-results)는 최종 topic 이 living 이면 시기·품목을 함께 맞춤. 어드민 폼은 리빙 선택 시 시기 고정·품목 5종만 노출, 승인 큐에 🏠리빙·품목 칩. 발행 데이터 42건 재분류(리빙 16 수정·육아→리빙 16 이동·마감 10 정규화). **예외(같은 날 저녁): 산모·예비맘 용품(산모 영양제·산모차·수유브라·튼살크림·젠더리빌·임신선물박스)은 어른 제품이지만 `parenting`+`['pregnancy']`** — 리빙은 전연령 단독이라 임신중 필터에서 사라지기 때문. 발행 285건 전수 스윕(워크플로우: 15장×19 분류 → 제안마다 사용주체·받는물건 2렌즈 반박 검증)으로 어른 경품(스타벅스·배민·상품권) 육아 카드 → 리빙, 산모용품 → 육아+임신중 확정 적용, 애매한 건은 사람 판단으로 남김
- 2026-09-15 **경품이 소액 기프티콘·적립금뿐인 이벤트 제외** (와이프 요청, 은재 확정): 제외 경품 = 커피·음료 기프티콘 / 적립금·포인트·자사몰 쿠폰 / 편의점·올리브영 등 소액 상품권 / 베이커리·케이크·아이스크림. 인정 경품 = 백화점 상품권 이상·상금 / 네이버페이 / 치킨 기프티콘 / 실물. 인정 경품이 하나라도 있으면 주된 경품 기준으로 살림. 표에 없거나 애매하면 skip 금지 → 검수 warn(사람 판단). RULES.md skip #11 · REVIEW-RULES 치명 결격 #6 · vision-extractor/normalizer. 기존 발행분 스윕 5건 보관(워크로그 §7)
- 2026-09-22 **현장 방문형 이벤트 제외** (은재): 팝업스토어 방문 인증·박람회(베페·맘앤베이비엑스포·코베) 부스 방문/현장 사은품/현장 추첨·매장/행사장 방문·현장 접수·현장 수령처럼 참여나 경품 수령에 특정 장소 방문이 필수면 skip. 기준 "집에서 스마트폰만으로 응모부터 수령까지 끝나는가". 온라인 응모로 끝나고 경품이 택배로 오면 홍보에 팝업·박람회가 섞여 있어도 유지. 온라인 응모+오프라인 혜택(초대권·클래스·산모교실)·수령 방법 불명확은 skip 금지 → 0.5/warn(사람 판단). RULES.md skip #12 · REVIEW-RULES 치명 결격 #7 · vision-extractor/normalizer. 기존 발행분 스윕은 미실시
- 2026-09-20 **수동 URL 큐(/admin/bulk-ingest) 맥 1시간 자동 처리** (`com.umbba.bdqueue` → `bd-queue.sh`, docs/MAC-SETUP-OPTION-C.md §5): 와이프가 넣은 게시물 URL(ingest_queue todo)은 새벽 `bd-run.sh`(계정 스캔)가 안 보던 사각지대 → 매시 정각 `bd_urls.py --from-queue`(BD 게시물 URL 직접 수집, 넣은 건수만 과금 → draft) → `bd_classify.py --ids`(그 회차 draft만) → `bd_review.py`. 큐 비면 비용 0, 새벽 루틴과 겹치면 건너뜀. 게시물 아닌 URL·비공개·이미지 없음은 failed+사유(웹 재시도 버튼). 웹은 등록만 — 분류가 맥 로컬 claude(구독)에 묶여 있어 웹 버튼을 만들어도 pending 시점이 같아서 맥 편입으로 결정
- 2026-08-29 **2차 AI 검수(리뷰어) + 점수 기반 자동 발행** 도입 (migration 023, docs/WORKLOG-2026-08-29-AI-REVIEW.md): 분류(pending) 후 맥 `bd_review.py`(REVIEW-RULES.md)가 점수(0~100)·pass/warn/fail·사유·택소노미 보정(fixes: 품목/키워드/시기/유형/브랜드)을 `ai_review_*` 컬럼에 기록. **pass & AUTO_PUBLISH_MIN_SCORE(기본 85)점+ & 썸네일 있음 & 마감 유효 카드는 매일 09:00 KST cron(notify-deadline)이 자동 발행(`published_by='auto'`)** — warn/fail/미검수만 `/admin/queue` 수기 검수. 사람 승인·반려·수정발행은 `review_feedback`에 자동 기록 → bd_review가 다음 실행 때 캘리브레이션 사례로 프롬프트에 주입(검수자 자기개선 루프). 1차 분류 skip은 삭제 전 `classify_skip_log`에 감사 기록. 구 "자동 발행 영구 금지" 정책은 이 조건부 자동 발행으로 개정(사용자 지시).

---

## 🤖 INGEST — 자동수집·AI 정규화

**책임**: Naver 블로그 검색 API로 매일 크롤링 → Gemini로 구조화 → pending 큐 자동 적재.

**Owns**:
- `src/modules/ingestion/` — service, normalizer (텍스트), vision-extractor (이미지)
- `src/app/api/cron/ingest/route.ts` — 매일 21:00 KST 실행
- `vercel.json` cron 설정 (INFRA와 공동)

**Doesn't own**:
- AI 추출의 UI/관리자 액션 → CURATOR (`ai-extract-actions.ts`는 CURATOR 폴더에 위치)
- 인스타 자동 크롤링 — **영구 금지** (정책)

**주요 결정 기록**:
- Gemini RPM 15 한도 → 배치 5개씩 + 4.5초 sleep
- 자동수집 결과는 `pending` 진입 — 2026-08-29부터 2차 AI 검수 pass·고점수(기본 85+)만 09:00 KST 조건부 자동 발행(CURATOR 결정 참조), 그 외는 수기 검수 (구 "자동 발행 영구 금지" 정책 개정)
- 인스타·틱톡 자동 크롤링 영구 금지 (BUSINESS_MODEL.md 정책)
- Naver Search API만 사용 (블로그 검색 결과)
- HEIC·JPG·PNG·WEBP 모두 Gemini Vision 직접 처리 (별도 변환 X)

---

## 🔐 AUTH — 인증·온보딩·게이트

**책임**: 회원가입·로그인·세션 관리. 비로그인 사용자 게이트. 자녀 정보 강제 온보딩.

**Owns**:
- `src/modules/user/` (PROFILE과 공유) — service, actions, EmailAuthForms, SignInButton, ChildrenForm, ViewGate, MigrationOnLogin, UserMenu
- `src/app/(web)/login/*` — 로그인 페이지
- `src/app/(web)/signup/*` — 가입 페이지
- `src/app/(web)/auth/` — OAuth/이메일 인증 콜백
- `src/proxy.ts` — 미들웨어 (로그인+자녀 정보 게이트)
- `src/shared/db/supabase-browser.ts`, `supabase-ssr.ts` — auth 쿠키 처리

**Doesn't own**:
- 자녀 정보 데이터 관리 → PROFILE (개념적 분리)
- 관리자 인증 (별도) → CURATOR

**주요 결정 기록**:
- ViewGate FREE_VIEW_LIMIT = 4 (5번째 카드부터 가입 유도)
- 이메일 로그인 후 `window.location.href` 풀 리로드 (router.push의 쿠키 race condition 회피)
- proxy.ts: 로그인 + 자녀 정보 없으면 `/signup/profile` 강제
- 소셜 로그인 버튼: `SignInButton.tsx` (카카오/구글, 공통 `signInWithOAuth`). 콜백 `/auth/callback`은 provider 무관
- 각 provider는 env 토글로 노출 제어 — 구글 `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED`, 카카오 `NEXT_PUBLIC_KAKAO_OAUTH_ENABLED` (Supabase Dashboard provider 활성화 + 토글 ON 필요)
- 구글은 계정 정지 이력으로 OFF 상태였음 → 재활성 시 Google Cloud OAuth 클라이언트 + Supabase 설정 확인
- 카카오 로그인 코드 구현 완료(2026-06-25). 네이버는 미구현 (향후)

---

## 👶 PROFILE — 자녀 정보·맞춤 추천

**책임**: 자녀 등록·수정 (다둥이 지원), 부모 역할, 자녀 월령 기반 추천 매칭.

**Owns**:
- `src/modules/personalization/` — service-server, MyPostsList, MigrationOnLogin
- `src/modules/user/ui/ChildrenForm.tsx` — 자녀 정보 폼 (AUTH와 공유)
- `src/app/(web)/me/page.tsx` — 마이페이지 (자녀 수정)
- `src/app/(web)/my/page.tsx` — 내 관심·신청 카드
- `src/app/(web)/signup/profile/page.tsx` — 강제 온보딩

**Doesn't own**:
- 인증·세션 → AUTH
- 카드 데이터 자체 → CURATOR/FRONT

**주요 결정 기록**:
- 다둥이 지원: 한 user_id에 여러 children 행
- 임신중 = gender 'X' + birth_date에 출산예정일
- "임신·육아 시기" 자동 계산은 children.birth_date 기준 + all_ages 항상 포함
- 자녀 정보 저장은 **result return 패턴** (server action에서 redirect X)

---

## 📊 ANALYTICS — 이벤트·통계

**책임**: 사용자 행동 이벤트 기록. KPI(UU, CTR) 대시보드.

**Owns**:
- `src/modules/analytics/` — service, track, ui (CardClickTracker, ExternalLinkButton)
- `src/app/api/track/route.ts` — 이벤트 수신 엔드포인트
- `src/app/admin/(private)/stats/page.tsx` — 대시보드
- `events` 테이블 (Supabase)

**Doesn't own**:
- 광고 노출 로깅 → ADS와 공동 (이벤트는 ANALYTICS, 광고 로직은 ADS)

**주요 결정 기록**:
- 이벤트 종류: card_click, source_link_click, status_mark, filter_change, login_attempt 등
- anon_id (localStorage UUID)로 비로그인도 추적
- RLS: 누구나 insert 가능, 조회는 service_role(관리자)만
- KPI 결정적 지표: CTR (source_link_click / card_click), 15% 이상 양호

---

## 💰 ADS — 광고·수익화

**책임**: 광고 슬롯 (배너·인앱·스폰서드 카드). 토스애즈 픽셀 (향후).

**Owns**:
- `src/modules/advertising/` — AdSlot, AdContext
- `src/modules/monetization/` — (향후 인앱 결제·구독 등)

**Doesn't own**:
- 토스 미니앱 자체 → TOSS

**주요 결정 기록**:
- 광고 한 화면 최대 2개, 카테고리 매칭 필수
- 의료·금융·사행성 거부 (정책)
- 사업자 등록 후에만 활성화 가능 (토스애즈·구글 애드센스)
- 현재 AdSlot은 placeholder

---

## 🔔 PUSH — 푸시 알림 (Stage 2)

**책임**: Web Push 인프라. 구독 관리. 발송 로직. (현재 미구현)

**Owns** (예정):
- `src/modules/notification/` — service, subscribe, send
- `public/sw.js` — Service Worker push 핸들러 (PWA와 공동)
- `push_subscriptions` 테이블 (이미 마이그레이션 009로 생성됨)

**Doesn't own**:
- 이메일·SMS 알림 → **영구 미사용** (정책)

**주요 결정 기록**:
- 알림 방식: **Web Push만**. 이메일·SMS 영구 X (BUSINESS_MODEL.md)
- 진행 시점: MAU 100+ 검증 후
- 필요 작업: VAPID 키 생성, sw.js 확장, 구독 UI, 발송 cron/trigger
- 2026-10-02 **관심 직후 푸시 권유 바텀시트** (`PushPromptSheet`, 옵트인 3%→ 개선 목적). 노출·거절 7일·비로그인 가입 연결·iOS 문구 규칙은 docs/PUSH-POLICY.md "권유(옵트인) 지점". 구독 로직은 `push-client.ts`로 추출해 PushSettings와 공유

---

## 🐻 BRAND — 마스코트·아이덴티티

**책임**: 시각 아이덴티티 (로고·아이콘·스플래시). 도메인 자산. 마케팅 이미지.

**Owns**:
- `src/shared/ui/Logo.tsx` — 인라인 SVG 미니 곰돌이
- `src/app/icon.png`, `apple-icon.png` — PWA·iOS 아이콘
- `public/bear-mascot.png` — 스플래시·SNS용
- `public/toss-thumbnail.png` — 토스 콘솔 썸네일
- `src/app/manifest.ts` — PWA 매니페스트 (PWA와 공유)
- `src/app/(web)/_components/SplashScreen.tsx` — 첫 진입 스플래시 (FRONT와 공유)

**Doesn't own**:
- Tailwind 색상 토큰 자체 → INFRA
- 카드 디자인 디테일 → FRONT

**주요 결정 기록**:
- 마스코트: 안테나에 하트 달린 조그마한 곰
- 슬로건: "엄빠 대신 매일 혜택 스캔 중 ♥"
- 컬러: rose-400 (#FB7185), pink-50 background
- 도메인: umbba-radar.com (Cloudflare Registrar, 2026-05-24)

---

## 🏗️ INFRA — DB·환경·배포

**책임**: 스키마 마이그레이션, 환경변수, 빌드·배포 설정, proxy/미들웨어.

**Owns**:
- `supabase/migrations/*.sql` — DB 스키마 (026 `ops_runs` 운영 로그까지)
- `.env.local`, Vercel env vars — 환경변수
- `next.config.ts` — 빌드 설정, Server Action body limit
- `vercel.json` — cron 설정 (INGEST와 공동)
- `src/proxy.ts` — Next.js 16 proxy 미들웨어 (AUTH와 공동)
- `src/shared/db/` — Supabase 클라이언트 4종 (anon, browser, ssr, service_role)
- `src/shared/utils/dday.ts`, `relative-time.ts` — KST 시간 유틸

**Doesn't own**:
- 각 모듈 비즈니스 로직 → 해당 담당자

**주요 결정 기록**:
- Next.js 16 + Turbopack + proxy.ts (middleware deprecated)
- Server Action body limit 10MB (인스타 스크린샷 HEIC 5MB+ 대응)
- maxDuration 60s (`/admin/new`에서 Gemini Vision 처리용)
- KST 모든 시간 계산은 +09:00 명시 (`toLocaleString`에 `timeZone: "Asia/Seoul"` 필수)
- Vercel Hobby plan + 도메인 public repo (배포 차단 회피)
- Vercel cron daily 21:00 KST

---

## 📱 PWA — 앱 설치·SW

**책임**: PWA 매니페스트, Service Worker, 앱 설치 진입점.

**Owns**:
- `src/app/manifest.ts` — manifest 정의 (BRAND과 공유)
- `public/sw.js` — Service Worker
- `src/app/(web)/_components/ServiceWorkerRegister.tsx` — SW 등록
- `src/app/(web)/_components/InstallBanner.tsx` — 자동 토스트 배너
- `src/modules/user/ui/InstallActions.tsx` — GNB 칩 + 시트 항목 + 모달

**Doesn't own**:
- 푸시 알림 → PUSH (Stage 2)

**주요 결정 기록**:
- PWA standalone 모드 감지 → 모든 설치 UI 자동 숨김
- iOS Safari → 공유 → 홈 화면 추가 가이드 모달
- Android Chrome `beforeinstallprompt` 이벤트 캐시 + fallback 안내
- 진입점 4곳: 자동 배너 + GNB 데스크탑 + 모바일 헤더 + 더보기 시트
- 2026-09-07 **안드로이드는 4곳 모두 구글 플레이(TWA `com.umbba_radar.twa`)로 일원화**: 인스타·카톡·네이버 인앱 웹뷰에선 `beforeinstallprompt`가 안 떠 PWA 안내가 막다른 길이었음 → https 플레이 링크는 어느 웹뷰에서든 열림. iOS 가이드·데스크탑 PWA 프롬프트는 유지. 매니페스트 `related_applications`+`prefer_related_applications`로 Chrome 자체 배너도 플레이로 유도·플레이 설치 기기엔 미노출. 클릭은 `install_click` 이벤트(platform/target). 인스타 프로필 링크는 스토어 URL이 아니라 홈페이지 유지(아이폰 유입·무료 열람 퍼널 보존)
- 2026-10-02 **인앱 브라우저 탈출 배너** (`(web)/_components/InAppBrowserBanner.tsx`, 감지 `shared/utils/inapp.ts`): 인스타·네이버·카톡 UA에서 상단 한 줄 "알림·관심 저장은 앱에서 돼요". Android 인스타·네이버 = `intent://` TWA(미설치면 플레이 fallback), 카톡 = `kakaotalk://web/openExternal`, iOS 인스타·네이버 = "··· → Safari로 열기" 안내. 강제 리다이렉트 X, 닫으면 세션 동안 숨김. 이벤트 `inapp_banner_impression`·`inapp_escape_click`(target)·`inapp_banner_dismiss`

---

## 🎁 TOSS — 토스 미니앱 (별도 프로젝트)

**책임**: 토스 인앱 출시 — Vite + @apps-in-toss/web-framework. Supabase DB 공유.

**Owns**:
- `umbba-radar-toss/` 전체 (별도 폴더, 별도 Vite 프로젝트)
- `granite.config.ts` — 토스 SDK 설정
- TDS Mobile 컴포넌트 활용

**Doesn't own**:
- 웹앱(umbba-radar) — 별도 코드베이스, 공유 자원만 Supabase

**주요 결정 기록**:
- WebView 기반 (Vite 6 + React 18 + TypeScript)
- @apps-in-toss/web-framework v2.6
- Supabase 동일 프로젝트 공유 (DB·RLS)
- 사업자등록증 불필요 (수익화 안 하면)
- 챌린지 "귀여운게 최고야" 출품 예정

---

## 📋 작업 라우팅 가이드 (Claude 사용법)

### 사용자가 작업 요청할 때

**Good (담당자 명시)**:
> "FRONT 담당자에게 카드 그림자 더 진하게 해줘"
> "CURATOR 쪽 AI 추출 프롬프트에 '굿즈' 카테고리 인식 추가"
> "AUTH 쿠키 race condition 다시 봐줘"

→ Claude는 즉시 해당 담당자의 Owns 폴더만 살펴보고 작업.

**Acceptable (작업 내용으로 추론)**:
> "5번째 카드 클릭 시 가입 화면 뜨는 거 한도 다시 늘려줘"

→ Claude가 자동으로 AUTH(ViewGate) 라우팅.

**Cross-team 요청은 명시**:
> "FRONT + CURATOR — 카드에 '광고' 배지 추가하고 PostForm에서 토글 가능하게"

→ 두 담당자 모두 작업, 변경 범위 명확.

### Claude가 작업할 때

1. **요청 받으면**: "이건 어느 담당자 영역?" 자문
2. **해당 담당자 Owns에 있는 파일들만** 우선 손댐
3. **다른 담당자 영역 침범 필요하면** 명시: "X 담당자 영역도 건드리는데 OK?"
4. **공유 영역**(BRAND·INFRA·SHARED) 변경 시 영향 받는 담당자 모두 점검

### 변경 사항 커밋 메시지에 담당자 prefix

```
feat(FRONT): 카드 NEW 배지 3일 → 5일로 조정
fix(AUTH): 이메일 로그인 쿠키 race condition
chore(BRAND): 마스코트 PNG 1.3MB 압축 → 600KB
feat(INGEST): 굿즈 카테고리 Gemini 프롬프트 추가
```

→ 향후 git log 검색 시 담당자별 변경 추적 쉬워짐.

---

## 의존성 그래프 (담당자 간 호출 관계)

```
FRONT ─────→ ANALYTICS (이벤트 기록)
  │
  ├──────→ AUTH (로그인 상태 확인)
  │
  └──────→ PROFILE (자녀 시기 기반 추천 receiver)

CURATOR ──→ INGEST (pending 큐 receiver)
   │
   ├──→ AUTH (관리자 인증 별도)
   │
   └──→ INFRA (Supabase Storage, DB 접근)

INGEST ───→ INFRA (DB·env·cron)

AUTH ─────→ INFRA (Supabase Auth, proxy)
   │
   └──→ PROFILE (자녀 정보 게이트)

PUSH ─────→ AUTH (구독 시 user 식별)
   │
   └──→ INFRA (push_subscriptions 테이블)

BRAND/PWA ─→ FRONT (스플래시·로고·아이콘 노출)
   │
   └──→ INFRA (manifest, env)
```

---

## 향후 추가 예정 담당자

| 담당자 | 진입 시점 | 책임 |
|---|---|---|
| 🔍 **SEARCH** | MAU 500+ | 검색 기능, Elasticsearch/Postgres FTS |
| 💬 **COMMUNITY** | Phase 3 | 댓글·후기 작성·공유 |
| 🎯 **CAMPAIGN** | 사업자등록 후 | 브랜드 직접 협찬·캠페인 관리 |
| 📞 **SUPPORT** | MAU 1000+ | 고객 문의·CS |

---

> 이 문서는 작업 정확도·범위 명확성을 위해 만들어진 살아있는 문서입니다.
> 새 모듈·기능 추가 시 해당 담당자 섹션도 같이 업데이트해주세요.
> 모듈 간 책임 충돌·중복 발생 시 이 문서를 합의의 기준으로 사용.
