// SPDX-License-Identifier: Apache-2.0
import type { ReactNode } from "react";
import { cn } from "~/lib/utils";

export function Tag({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-full bg-inset px-2 font-mono text-[0.6875rem] whitespace-nowrap text-muted-foreground",
        className,
      )}
    >
      {children}
    </span>
  );
}
