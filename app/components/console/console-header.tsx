// SPDX-License-Identifier: Apache-2.0
import { Palette } from "lucide-react";
import { useState, type ReactNode } from "react";
import { AppearanceDialog } from "~/components/scoplen/appearance-dialog";
import { Mark } from "~/components/scoplen/mark";
import { Button } from "~/components/ui/button";
import { useLocale } from "~/lib/locale";
import { cn } from "~/lib/utils";

export interface ConsoleHeaderProps {
  /** Role badge shown beside the Scoplen tab brand ("Team console" or "Operator console"). */
  contextLabel: string;
  /** Optional left-side team context slot (e.g. team switcher trigger). */
  leftSlot?: ReactNode;
  /** Right-side account identifier or status indicator. */
  rightSlot?: ReactNode;
  /** Optional cross-navigation link when signed out (e.g. /operator or /). */
  crossLink?: { href: string; label: string };
  /** Session control callbacks when authenticated. */
  sessionControls?: {
    busy: boolean;
    lockDisabled?: boolean;
    signOutDisabled?: boolean;
    signOutLabel: string;
    lockLabel: string;
    onLock: () => void;
    onSignOut: () => void;
  };
}

/**
 * Top application bar modeled on `scoplen/client`'s `Frame`: quiet chrome,
 * a compact brand lockup, and inline theme/language/session controls.
 */
export function ConsoleHeader({
  contextLabel,
  leftSlot,
  rightSlot,
  crossLink,
  sessionControls,
}: ConsoleHeaderProps) {
  const { t } = useLocale();
  const [appearanceOpen, setAppearanceOpen] = useState(false);

  return (
    <>
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b-(length:--scoplen-border-width) border-border bg-background px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-8 shrink-0 items-center gap-2">
            <Mark size="1.25rem" className="text-primary" />
            <span
              lang="en"
              className={cn(
                "font-serif text-[0.9375rem] font-medium tracking-[-0.01em] text-foreground",
                sessionControls && "max-[380px]:sr-only",
              )}
            >
              Scoplen
            </span>
          </div>
          <span className="hidden h-4 w-px bg-border sm:block" aria-hidden="true" />
          <span className="hidden text-[0.6875rem] font-semibold tracking-[0.08em] text-muted-foreground uppercase sm:inline">
            {contextLabel}
          </span>
          {leftSlot}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {rightSlot}
          <Button
            variant="ghost"
            size="sm"
            aria-label={t("Appearance & language", "外观与语言")}
            title={t("Appearance & language", "外观与语言")}
            onClick={() => setAppearanceOpen(true)}
            className="gap-1.5 px-2.5"
          >
            <Palette aria-hidden="true" className="size-4" />
            <span className="hidden md:inline">
              {t("Appearance", "外观与语言")}
            </span>
          </Button>
          {crossLink ? (
            <a
              href={crossLink.href}
              className="inline-flex h-8 items-center rounded-md px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-inset hover:text-foreground"
            >
              {crossLink.label}
            </a>
          ) : null}
          {sessionControls ? (
            <>
              <Button
                variant="ghost"
                size="sm"
                disabled={sessionControls.lockDisabled ?? sessionControls.busy}
                onClick={sessionControls.onLock}
              >
                {sessionControls.lockLabel}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                busy={sessionControls.busy}
                disabled={sessionControls.signOutDisabled}
                onClick={sessionControls.onSignOut}
              >
                {sessionControls.signOutLabel}
              </Button>
            </>
          ) : null}
        </div>
      </header>
      <AppearanceDialog open={appearanceOpen} onOpenChange={setAppearanceOpen} />
    </>
  );
}
