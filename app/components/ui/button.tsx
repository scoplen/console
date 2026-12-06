// SPDX-License-Identifier: Apache-2.0
import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes, Ref } from "react";
import { cn } from "~/lib/utils";

export const buttonVariants = cva(
  [
    "relative inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-medium whitespace-nowrap select-none",
    "transition-[background-color,color,border-color,transform,box-shadow] duration-(--duration-micro) ease-(--ease-out)",
    "disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-55",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  ].join(" "),
  {
    variants: {
      variant: {
        primary:
          "ui-control bg-primary text-primary-foreground hover:bg-primary-hover",
        default:
          "ui-control bg-primary text-primary-foreground hover:bg-primary-hover",
        secondary:
          "ui-control border-border-strong! bg-raised text-foreground hover:bg-inset",
        outline:
          "ui-control border-border-strong! bg-transparent text-foreground hover:bg-inset",
        ghost:
          "border-(length:--scoplen-border-width) border-transparent text-foreground hover:bg-inset",
        destructive:
          "ui-control bg-attention text-attention-foreground hover:opacity-90",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-10 rounded-md px-6",
        icon: "size-8 rounded-md p-0",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  busy?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * Tactile Scoplen button mapped to shadcn/ui variants.
 * While `busy`, the label stays in flow (invisible) so layout width never shifts.
 */
export function Button({
  className,
  variant = "secondary",
  size = "default",
  busy = false,
  disabled,
  type = "button",
  children,
  ref,
  ...props
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      <span
        className={cn(
          "inline-flex items-center justify-center gap-2",
          busy && "invisible",
        )}
      >
        {children}
      </span>
      {busy ? (
        <span
          aria-hidden="true"
          className="absolute inset-0 grid place-items-center"
        >
          <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
        </span>
      ) : null}
    </button>
  );
}
