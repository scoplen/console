// SPDX-License-Identifier: Apache-2.0
import type { ReactNode } from "react";
import { Mark, type MarkMood } from "./mark";
import { cn } from "~/lib/utils";

export function EmptyState({
  children,
  mood = "rest",
  look,
  large,
  attention,
  className,
}: {
  children: ReactNode;
  mood?: MarkMood;
  look?: { x: number; y: number };
  large?: boolean;
  attention?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "ui-empty-surface scoplen-rise flex flex-col items-center justify-center px-6 py-12 text-center text-sm text-muted-foreground",
        className,
      )}
    >
      <Mark
        size={large ? "4rem" : "2.75rem"}
        mood={mood}
        look={look}
        className={cn(
          "mb-4",
          attention
            ? "text-attention"
            : large
              ? "text-primary"
              : "text-egg",
        )}
      />
      {children}
    </div>
  );
}
