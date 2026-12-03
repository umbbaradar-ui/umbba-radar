// ============================================
// 가입 안내 페이지 — /signup
// ViewGate 가 2건째 카드 클릭 시 이쪽으로 보냄
// 가치 제안 + 소셜 로그인(카카오/구글, env 토글) + 이메일 가입
// ============================================

import Link from "next/link";
import { redirect } from "next/navigation";
import {
  GoogleSignInButton,
  KakaoSignInButton,
} from "@/modules/user/ui/SignInButton";
import { Logo } from "@/shared/ui/Logo";
import { getCurrentUser } from "@/modules/user/service";
import { safeNext } from "@/shared/utils/safe-next";
import { Icon3D } from "@/shared/ui/Icon3D";

interface PageProps {
  searchParams: Promise<{ next?: string; reason?: string }>;
}

export default async function SignupPage({ searchParams }: PageProps) {
  const { next, reason } = await searchParams;
  const kakaoEnabled = process.env.NEXT_PUBLIC_KAKAO_OAUTH_ENABLED === "true";
  const googleEnabled = process.env.NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED === "true";
  const user = await getCurrentUser();

  // 이미 로그인 상태면 다음 페이지로
  if (user) {
    redirect(safeNext(next));
  }

  return (
    <main className="mx-auto max-w-md px-5 py-8">
      <div className="rounded-2xl bg-white p-6 shadow-sm">
        <header className="mb-6 text-center">
          <div className="flex justify-center">
            <Logo size={48} className="text-accent" />
          </div>
          <h1 className="mt-4 text-xl font-extrabold tracking-tight text-slate-900">
            {reason === "more" ? "더 보고 싶으시면" : "가입하고 시작하기"}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            간단한 가입 한 번이면
            <br />
            끝까지 놓치지 않게 도와드려요.
          </p>
        </header>

        <ul className="mb-6 space-y-2 rounded-xl bg-amber-50/70 p-4 text-xs leading-relaxed text-amber-900">
          <li>✓ 자녀 시기에 맞는 혜택만 자동 큐레이션</li>
          <li>✓ 신청함·관심 기록 모든 기기 동기화</li>
          <li>✓ <strong>다둥이는 각각</strong> 추천받기</li>
          <li>✓ 마감 임박 알림 (출시 예정)</li>
        </ul>

        {/* 소셜 로그인 — provider별 env 토글로 on/off (콘솔 설정 완료 후 켜기) */}
        {(kakaoEnabled || googleEnabled) && (
          <>
            <div className="space-y-3">
              {kakaoEnabled && <KakaoSignInButton next={next} />}
              {googleEnabled && <GoogleSignInButton next={next} />}
            </div>
            <p className="mt-3 text-center text-xs text-slate-400">
              1초 가입 · 비밀번호 X
            </p>
            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-xs text-slate-400">또는</span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>
          </>
        )}

        <Link
          href={`/signup/email${next ? `?next=${encodeURIComponent(next)}` : ""}`}
          className="flex w-full items-center justify-center gap-3 rounded-full bg-cocoa px-4 py-3.5 text-sm font-bold text-white transition hover:bg-slate-800"
        >
          <Icon3D name="letter" size={20} />
          <span>이메일로 가입</span>
        </Link>

        <div className="mt-5 border-t border-slate-100 pt-4 text-center text-xs text-slate-400">
          이미 가입했어요?
          <Link
            href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`}
            className="ml-1 font-medium text-slate-600 underline"
          >
            로그인
          </Link>
        </div>

        <div className="mt-2 text-center">
          <Link href="/" className="text-xs text-slate-400 underline">
            나중에 할게요 (둘러보기)
          </Link>
        </div>
      </div>
    </main>
  );
}
