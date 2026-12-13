// SPDX-License-Identifier: Apache-2.0
import { cva, type VariantProps } from "class-variance-authority";
import type { HTMLAttributes } from "react";
import { cn } from "~/lib/utils";

const alertVariants = cva(
  "relative grid w-full grid-cols-[minmax(0,1fr)] gap-1 rounded-lg border-(length:--scoplen-border-width) px-4 py-3 text-sm",
  {
    variants: {
      variant: {
        default: "border-border bg-raised text-foreground shadow-(--scoplen-shadow-card)",
        info: "border-primary/35 bg-primary/8 text-foreground",
        destructive: "border-attention/45 bg-attention/10 text-foreground",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export function Alert({
  className,
  variant,
  ...props
}: HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>) {
  return (
    <div
      role="status"
      data-slot="alert"
      className={cn(alertVariants({ variant }), className)}
      {...props}
    />
  );
}

export function AlertTitle({
  className,
  ...props
}: HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h2
      data-slot="alert-title"
      className={cn("m-0 text-sm font-semibold leading-snug", className)}
      {...props}
    />
  );
}

export function AlertDescription({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="alert-description"
      className={cn("text-sm leading-relaxed", className)}
      {...props}
    />
  );
}
