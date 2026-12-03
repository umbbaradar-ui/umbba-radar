// ============================================
// 3D 아이콘 — Microsoft Fluent Emoji 3D (MIT) webp, public/icons3d/*.webp
// 기기마다 그림이 다른 기본 이모지 대신 한 벌로 통일 (2026-12-03 디자인 개편).
// 기호(✓ ✕ ★ ⚠)는 여기 말고 텍스트 기호/SVG를 쓴다.
// ============================================

import Image from "next/image";
import type { StageCategory } from "@/shared/types/post";

export type Icon3DName =
  | "baby"
  | "backpack"
  | "balloon"
  | "bell"
  | "book"
  | "bottle"
  | "calendar"
  | "camera"
  | "clock"
  | "compass"
  | "gear"
  | "gift"
  | "handshake"
  | "heart"
  | "house"
  | "letter"
  | "megaphone"
  | "memo"
  | "phone"
  | "pregnant"
  | "search"
  | "sparkles"
  | "star"
  | "teddy";

interface Props {
  name: Icon3DName;
  size?: number;
  className?: string;
  priority?: boolean;
}

export function Icon3D({ name, size = 20, className, priority }: Props) {
  return (
    <Image
      src={`/icons3d/${name}.webp`}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      priority={priority}
      unoptimized
      className={`inline-block shrink-0 object-contain ${className ?? ""}`}
      style={{ width: size, height: size }}
    />
  );
}

/** 시기 → 3D 아이콘 (시안-3 대응표). 전연령 칸은 리빙(house)과 같은 그림 */
export const STAGE_ICON3D: Record<StageCategory, Icon3DName> = {
  pregnancy: "pregnant",
  newborn: "baby",
  infant: "bottle",
  toddler: "teddy",
  elementary: "backpack",
  all_ages: "house",
};

/** 곰 포즈 (빈 화면·로그인·홈 인사 카드 전용 — 카드 목록 사이에는 쓰지 않는다) */
export type BearPose = "full" | "point" | "surprise" | "receipt" | "calendar";

const POSE_RATIO: Record<BearPose, number> = {
  full: 176 / 320,
  point: 224 / 360,
  surprise: 165 / 320,
  receipt: 177 / 320,
  calendar: 173 / 320,
};

export function BearPoseImage({
  pose,
  height = 120,
  className,
  priority,
}: {
  pose: BearPose;
  height?: number;
  className?: string;
  priority?: boolean;
}) {
  const width = Math.round(height * POSE_RATIO[pose]);
  return (
    <Image
      src={`/bear/${pose}.webp`}
      alt=""
      aria-hidden="true"
      width={width}
      height={height}
      priority={priority}
      unoptimized
      className={`pointer-events-none select-none ${className ?? ""}`}
      style={{ width, height }}
    />
  );
}
