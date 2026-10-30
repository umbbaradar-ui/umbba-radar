// ============================================
// ops_runs 기록 — 운영 작업 결과를 (job, KST 날짜) 당 1행으로 남긴다 (migration 026, 2026-10-31·12-13 재적층)
//   같은 날 재실행은 카운터 합산·run_count+1. 실패해도 호출부를 깨지 않는다(best-effort).
//   026 미적용 DB면 경고 1줄만 남기고 넘어간다.
// ============================================

import "server-only";
import { supabaseServer } from "@/shared/db/supabase-server";

import { kstDateString, mergeOpsRun, type OpsRow, type OpsRunInput } from "./ops-runs-core";

export type { OpsRunInput, OpsRunCounts } from "./ops-runs-core";

export async function recordOpsRun(input: OpsRunInput): Promise<void> {
  try {
    const runDate = kstDateString();
    const { data: prev, error: selErr } = await supabaseServer
      .from("ops_runs")
      .select("*")
      .eq("job", input.job)
      .eq("run_date", runDate)
      .maybeSingle();
    if (selErr) {
      console.warn(`[ops_runs] 조회 실패(026 미적용?) — ${selErr.message}`);
      return;
    }
    const row = mergeOpsRun((prev as OpsRow | null) ?? null, input, runDate, new Date().toISOString());
    const { error } = await supabaseServer.from("ops_runs").upsert(row, { onConflict: "job,run_date" });
    if (error) console.warn(`[ops_runs] 기록 실패 — ${error.message}`);
  } catch (e) {
    console.warn("[ops_runs] 기록 예외:", e instanceof Error ? e.message : e);
  }
}
