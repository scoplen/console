// SPDX-License-Identifier: AGPL-3.0-only
import { ExternalLink } from "lucide-react";
import { buttonVariants } from "~/components/ui/button";
import { cn } from "~/lib/utils";

export function ProviderSignInLink({
  href,
  children,
  variant = "secondary",
}: {
  href: string;
  children: string;
  variant?: "primary" | "secondary";
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      className={cn(
        buttonVariants({ variant, size: "sm" }),
        "h-auto min-h-8 max-w-full py-1 wrap-anywhere whitespace-normal",
      )}
    >
      <ExternalLink aria-hidden="true" className="size-3.5" />
      {children}
    </a>
  );
}
