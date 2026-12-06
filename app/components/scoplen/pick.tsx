// SPDX-License-Identifier: Apache-2.0
import { cn } from "~/lib/utils";

/** The open-eye selection indicator pill on the left edge of active rows/items. */
export function Pick({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("scoplen-pick", className)} />;
}
