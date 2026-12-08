# 엄빠레이더 푸시 알림 정책 (v1)

> 확정 2026-06-22. 발송 인프라(cron)는 아직 미구현 — VAPID 점화 후 **이 문서를 기준으로** 구현.
> 대원칙: **개별 카드 = 알림 X. 하루치 몰아서 다이제스트. 조용한 시간 보호(육아앱).**

---

## 1. 발송 스케줄 — "둘 다" (아침=발견 / 저녁=행동)

| 시각 (KST) | 종류 | 내용 예시 |
|---|---|---|
| **아침 10:00** | 맞춤/신규 다이제스트 | "○○님, 안 본 사이 **내 아이 맞춤 N건**이 새로 떴어요 👶" |
| **저녁 20:00** | 마감 임박 | "⏰ 관심·신청한 카드 **N건**이 내일 마감돼요" |

- 아침 = 발견(맞춤·새 협찬), 저녁 = 행동 유도(마감).
- 각 시각 **0건이면 발송 안 함**.

---

## 2. 아침 다이제스트 계산

- **N = 마지막 발송(또는 마지막 방문) 이후**, 사용자가 켠 항목(맞춤·새 협찬)에 맞는 **신규 카드 수**.
- 자녀 등록자 → "내 아이 맞춤 N건". 미등록 → "새 혜택 N건" (**신규 ≥3건일 때만**).
- 클릭 → 홈(내 아이 필터).

## 3. 저녁 마감 임박

- 사용자가 **관심/신청함** 표시한 카드 중 **D-1(내일 마감)** 인 것.
- 클릭 → `/my`(내 레이더) 또는 해당 카드.
- 0건이면 발송 안 함.

---

## 4. 가드레일 (스팸·이탈 방지 — 정책 핵심)

| 룰 | 값 | 이유 |
|---|---|---|
| 시각당 최대 | **1건** (하루 최대 2) | 폭탄 금지 |
| **조용한 시간** | **21:00~08:00 발송 절대 금지** | 🔴 밤 알림 = 애 깨움 = 앱 삭제 |
| 0건 발송 | 금지 (N≥1) | 빈 알림 금지 |
| 오늘 방문함 | 아침 다이제스트 스킵 | 이미 봤는데 또 보내면 스팸 |
| 중복 | 이미 알린 카드 제외 | 같은 거 두 번 X |
| 미등록 사용자 신규 | ≥3건일 때만 아침 발송 | 1건 갖고 안 깨움 |

---

## 5. 재방문 / 이탈 단계

- **3일+ 미방문**: 문구 강조 — "3일 동안 못 본 맞춤 **N건**이 기다려요".
- **14일+ 미방문**: 발송 빈도 **주 1회**로 낮춤 (떠난 사람 안 괴롭힘).

---

## 6. 항목 선호 (사용자 설정 반영)

- 사용자가 끈 항목은 발송 제외. 항목: 전체 / 마감 임박 / 새 협찬·체험단 / 내 아이 맞춤 / 후기·꿀팁.
- 현재 저장 = `localStorage` 키 `umbba-radar:push-categories` (`PushSettings.tsx`).
- ⚠️ 발송 cron 도입 시 **서버 테이블로 동기화 필요** (cron이 클라 localStorage를 못 읽음).

---

## 7. 구현 메모 (TODO — 푸시 점화 시)

1. **VAPID env를 Vercel에 등록**: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (로컬 `.env.local`엔 이미 있음).
2. **Vercel cron 2개** (`vercel.json`): `0 1 * * *`(10:00 KST), `0 11 * * *`(20:00 KST) — UTC 기준 변환 주의.
3. **필요 데이터**: 사용자별 `last_notified_at`·`last_visited_at` (N 계산·중복방지), 서버측 카테고리 선호.
4. **재사용**: `src/modules/notification/push-service.ts`(`sendToMany`), `push_subscriptions` 테이블(마이그레이션 009), `actions.ts`.
5. **발송 API/cron route**: `src/app/api/cron/notify-deadline`(이미 존재) 확장 + 아침 다이제스트용 신규.

---

## 현재 상태 (2026-06-22)

- ✅ 구독 UI: 더보기 → 푸시 알림 설정(전체/항목), `/notifications`·`/my` 유도 배너.
- ✅ 구독 저장·발송 함수: 구현됨(미가동).
- ⬜ VAPID(Vercel)·발송 cron·서버 선호 동기화: **미구현** → 위 7번.

## 권유(옵트인) 지점 — 2026-10-02 추가

- **관심 직후 바텀시트** (`notification/ui/PushPromptSheet.tsx`, `StatusButtons`에서 ☆관심을 켠 직후). prime-then-permission: 시트에서 [알림 받기]를 눌렀을 때만 브라우저 권한 요청. 구독 로직은 `notification/push-client.ts`(PushSettings와 공용).
- 안 띄움: 이미 구독(on) · 권한 거부(denied) · 미지원 브라우저(인앱 웹뷰 등 → 인앱 배너가 담당) · [다음에 할게요] 후 **7일** · 같은 세션 2회째. 신청함 체크·관심 해제엔 안 뜸. 온보딩(`/signup/profile`)·튜토리얼(`/`)엔 관심 버튼이 없어 겹치지 않음.
- 비로그인: [알림 받기] → 기존 가입 시트(`SignupSheet`, surface `push_prompt`). 가입 후 같은 카드로 돌아오면 시트 재개(권한 단계).
- iOS + 홈 화면 미설치: 권한 요청 대신 "홈 화면에 추가하면 알림" 안내.
- 이벤트: `push_prompt_impression` / `push_prompt_accept`(result: granted·denied·default·signup·ios_guide) / `push_prompt_dismiss` — properties `variant`(standard·signup·ios_install), `post_id`.


## 가동 — 2026-12-08 (M6, 은재 "다같이 고쳐줘")

- 증상: 켜기를 눌러도 다시 꺼짐(앱·웹). 원인 3가지를 함께 고침.
  1. 권한 요청 앞에 다른 대기(서비스워커 준비 등)가 끼면 iOS·일부 안드로이드가 '사용자 동작 아님'으로 보고 창 없이 `default` → 꺼짐. → `Notification.requestPermission()`을 탭 직후 첫 대기로.
  2. 구독·서버 저장 실패(비로그인·VAPID 없음)를 조용히 삼키고 '켜짐' 표시 → 이제 **서버 저장까지 성공해야 켜짐**, 실패 이유를 쉬운 말로 보여줌. 로그인 안 했으면 '로그인 필요' 상태.
  3. 상태 판정이 기기 구독만 봤음 → 서버(push_subscriptions)에 있는지도 확인, 없으면 로그인 상태일 때 자동 재저장.
- 발송: `/api/cron/push-digest?slot=morning`(**12:00 KST** — 은재 12/8: 10시는 육아로 바쁜 시간, 1절 10:00을 대체) · `?slot=evening`(20:00 KST), 로직 `src/modules/notification/digest.ts`. 위 1~5절 규칙 그대로. 기존 `notify-deadline`의 09시 마감 푸시는 저녁 다이제스트로 이전(중복 방지).
- 서버 선호 동기화: `push_subscriptions.categories`(migration 025). 모달에서 종류를 바꾸면 서버에도 반영.
- 기록: `push_send_log`(사용자·종류·날짜 UNIQUE = 하루 1번), 회차 요약 `events.ops_push_digest`, 켜기 결과 `events.push_enable_result`(ok·reason).
- 점검: `GET /api/health` → `push: true/false`(VAPID). 관리자 `GET /api/cron/push-digest?check=1`·`?slot=morning&dry=1`(Bearer CRON_SECRET).
- 025 미실행이어도 동작한다: 종류 선택은 전부 켠 것으로, 방문 기반 규칙(오늘 방문·주1회)은 건너뛰고, 하루 1번 중복 방지는 `events.push_sent`로 대체. 025 실행하면 자동으로 정식 경로 사용.
- 남은 것: `last_notified_at` 대신 push_send_log 사용. 후기·꿀팁(tips) 종류는 발송 대상 아직 없음(설정만).
