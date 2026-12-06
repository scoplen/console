// SPDX-License-Identifier: Apache-2.0
import { Mark, type MarkProps } from "./mark";
import { cn } from "~/lib/utils";

export interface LockupProps {
  size?: "sm" | "md" | "lg";
  className?: string;
  mark?: Omit<MarkProps, "size" | "title">;
}

const scaleClass: Record<NonNullable<LockupProps["size"]>, string> = {
  sm: "scoplen-lockup-sm",
  md: "scoplen-lockup-md",
  lg: "scoplen-lockup-lg",
};

/** The Scoplen mark beside the wordmark "Scoplen" in Lora 500. */
export function Lockup({ size = "md", className, mark }: LockupProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center font-serif font-medium text-foreground",
        scaleClass[size],
        className,
      )}
    >
      <Mark size="0.933em" {...mark} />
      <span lang="en">Scoplen</span>
    </span>
  );
}
