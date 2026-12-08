"use server";

// ============================================
// Push 구독 Server Actions — 클라이언트의 토글이 호출
// ============================================

import { getServerSupabase } from "@/shared/db/supabase-ssr";
import {
  saveSubscription,
  removeSubscription,
  subscriptionExists,
  updateSubscriptionCategories,
} from "./push-service";

async function currentUserId(): Promise<string | null> {
  try {
    const supabase = await getServerSupabase();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return user?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * 브라우저에서 받은 PushSubscription을 직렬화해 전달받고 DB 저장.
 * 로그인 안 됐으면 error "login".
 */
export async function subscribePushAction(input: {
  endpoint: string;
  p256dh: string;
  auth: string;
  categories?: string[];
  userAgent?: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, error: "login" };
  if (!input.endpoint || !input.p256dh || !input.auth) {
    return { ok: false, error: "invalid subscription" };
  }
  return saveSubscription(
    userId,
    { endpoint: input.endpoint, p256dh: input.p256dh, auth: input.auth },
    input.userAgent ?? null,
    input.categories
  );
}

/** 이 기기 구독이 서버에 있는지 (endpoint null 이면 로그인 여부만) */
export async function checkPushSubscriptionAction(
  endpoint: string | null
): Promise<{ loggedIn: boolean; exists: boolean }> {
  const userId = await currentUserId();
  if (!userId) return { loggedIn: false, exists: false };
  if (!endpoint) return { loggedIn: true, exists: false };
  return { loggedIn: true, exists: await subscriptionExists(userId, endpoint) };
}

/** 알림 종류 선택을 서버에 반영 (이 기기 구독 기준) */
export async function updatePushCategoriesAction(
  endpoint: string,
  categories: string[]
): Promise<{ ok: boolean; error?: string }> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, error: "login" };
  return updateSubscriptionCategories(userId, endpoint, categories);
}

/** 구독 해지 — endpoint 단위 */
export async function unsubscribePushAction(
  endpoint: string
): Promise<{ ok: boolean; error?: string }> {
  const userId = await currentUserId();
  if (!userId) return { ok: false, error: "login" };
  return removeSubscription(userId, endpoint);
}
