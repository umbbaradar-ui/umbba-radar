// ============================================
// ops_runs 순수 계산부 — 날짜·합산 (server-only 없음, 단위 시험 가능) — 2026-10-31
// ============================================

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** KST 기준 YYYY-MM-DD */
export function kstDateString(now: number = Date.now()): string {
  return new Date(now + KST_OFFSET_MS).toISOString().slice(0, 10);
}

export interface OpsRunCounts {
  candidates?: number;
  published?: number;
  archived?: number;
  skipped_offline_prize?: number;
  skipped_unknown_deadline?: number;
  skipped_no_thumb?: number;
  manual_candidates?: number;
}

export interface OpsRunInput {
  job: string;
  counts: OpsRunCounts;
  error?: string | null;
  /** 그날 detail 에 합쳐 넣을 값. 배열 키(offline_blocked 등)는 이어 붙이고(id 중복 제거) 최대 50개로 자른다 */
  detail?: Record<string, unknown>;
}

/** 실행마다 실제로 일어난 일 — 같은 날 재실행이면 합산 (발행·보관·가드 차단은 대상이 pending 에서 빠지므로 중복 없음) */
const ACTION_KEYS: (keyof OpsRunCounts)[] = ["published", "archived", "skipped_offline_prize"];
/** 그 시점 대기열 상태 — 재실행 때 같은 카드가 다시 세어지므로 마지막 실행 값으로 덮는다 */
const SNAPSHOT_KEYS: (keyof OpsRunCounts)[] = [
  "candidates",
  "skipped_unknown_deadline",
  "skipped_no_thumb",
  "manual_candidates",
];

export type OpsRow = Record<string, unknown> & { run_count?: number; failures?: number; ok?: boolean; detail?: Record<string, unknown> | null };

/** 순수 함수 — 기존 행(없으면 null)과 이번 실행을 합친 upsert 값 (단위 시험용으로 export) */
export function mergeOpsRun(prev: OpsRow | null, input: OpsRunInput, runDate: string, nowIso: string): Record<string, unknown> {
  const failed = Boolean(input.error);
  const row: Record<string, unknown> = {
    job: input.job,
    run_date: runDate,
    run_count: Number(prev?.run_count ?? 0) + 1,
    ok: (prev ? prev.ok !== false : true) && !failed,
    failures: Number(prev?.failures ?? 0) + (failed ? 1 : 0),
    last_error: failed ? String(input.error).slice(0, 500) : (prev?.last_error ?? null),
    last_run_at: nowIso,
  };
  if (!prev) row.first_run_at = nowIso;
  for (const k of ACTION_KEYS) {
    row[k] = Number(prev?.[k] ?? 0) + Number(input.counts[k] ?? 0);
  }
  for (const k of SNAPSHOT_KEYS) {
    row[k] = Number(input.counts[k] ?? 0);
  }
  const detail: Record<string, unknown> = { ...(prev?.detail ?? {}) };
  for (const [k, v] of Object.entries(input.detail ?? {})) {
    const old = detail[k];
    if (!Array.isArray(v)) {
      detail[k] = v;
      continue;
    }
    // 배열은 이어 붙이되 id 가 같은 항목은 한 번만 (최근 50개)
    const merged: unknown[] = [];
    const seen = new Set<string>();
    for (const item of [...(Array.isArray(old) ? old : []), ...v]) {
      const id = item && typeof item === "object" && "id" in item ? String((item as { id: unknown }).id) : null;
      if (id !== null) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      merged.push(item);
    }
    detail[k] = merged.slice(-50);
  }
  row.detail = detail;
  return row;
}
