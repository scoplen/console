// SPDX-License-Identifier: Apache-2.0
import type { HTMLAttributes } from "react";
import { cn } from "~/lib/utils";

export function Skeleton({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="skeleton"
      className={cn("animate-pulse rounded-md bg-inset", className)}
      {...props}
    />
  );
}
