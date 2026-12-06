// SPDX-License-Identifier: Apache-2.0
import { Mark, type MarkMood } from "./mark";
import { cn } from "~/lib/utils";

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) {
    h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  }
  return h >>> 0;
}

const poses: { tilt: number; look: { x: number; y: number }; mood: MarkMood }[] =
  [
    { tilt: 0, look: { x: 0, y: 0 }, mood: "rest" },
    { tilt: 12, look: { x: 0.6, y: -0.3 }, mood: "awake" },
    { tilt: -6, look: { x: -0.7, y: 0.2 }, mood: "awake" },
    { tilt: 18, look: { x: 0.3, y: 0.5 }, mood: "rest" },
    { tilt: -12, look: { x: 0.8, y: 0 }, mood: "awake" },
    { tilt: 6, look: { x: -0.4, y: -0.6 }, mood: "rest" },
  ];

export interface HostEggProps {
  seed: string;
  active?: boolean;
  attention?: boolean;
  size?: string;
  className?: string;
  blink?: unknown;
  mood?: MarkMood;
}

/**
 * Deterministic pose per resource/host/team/member ID, giving every entity a
 * quiet individuality matching `scoplen/client`.
 */
export function HostEgg({
  seed,
  active,
  attention,
  size = "1.5rem",
  className,
  blink,
  mood,
}: HostEggProps) {
  const pose = poses[hash(seed) % poses.length]!;
  const tone = attention
    ? "text-attention"
    : active
      ? "text-primary"
      : "text-egg";
  return (
    <Mark
      size={size}
      tilt={pose.tilt}
      look={pose.look}
      mood={mood ?? (attention ? "low" : pose.mood)}
      blink={blink}
      className={cn(
        "shrink-0 transition-colors duration-(--duration-state)",
        tone,
        className,
      )}
    />
  );
}
