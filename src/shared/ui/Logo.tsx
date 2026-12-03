// ============================================
// 엄빠레이더 로고 — 3D 곰 얼굴 (원형)
// 2026-12-03 디자인 개편: 하트 안테나 납작 SVG 곰 → 앱 아이콘과 같은 3D 곰 얼굴.
// 이미지: public/bear/face-96.webp (96px, 약 3KB). 48px 이하로 쓰므로 2x 대응.
// className은 크기·위치·테두리 조정용 (예전 text-* 색 클래스는 무시돼도 무방).
// ============================================

import Image from "next/image";

interface Props {
  size?: number;
  className?: string;
  /** 첫 화면(헤더 등)에서 바로 보이는 자리면 true */
  priority?: boolean;
}

export const BEAR_FACE_SRC = "/bear/face-96.webp";

export function Logo({ size = 24, className, priority }: Props) {
  return (
    <Image
      src={BEAR_FACE_SRC}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      priority={priority}
      unoptimized
      className={`inline-block shrink-0 rounded-full object-cover ${className ?? ""}`}
      style={{ width: size, height: size }}
    />
  );
}

/** 🐻 이모지 자리를 대신하는 인라인 곰 얼굴 (글자 높이에 맞춤) */
export function BearFace({
  size = 20,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return <Logo size={size} className={className} />;
}
