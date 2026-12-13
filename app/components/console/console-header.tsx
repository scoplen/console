// SPDX-License-Identifier: Apache-2.0
import { Palette } from "lucide-react";
import { useState, type ReactNode } from "react";
import { AppearanceDialog } from "~/components/scoplen/appearance-dialog";
import { Mark } from "~/components/scoplen/mark";
import { Badge } from "~/components/ui/badge";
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
 * Top application bar modeled on `scoplen/client`'s `Frame`: quiet stone chrome,
 * a raised brand pill led by the Scoplen mark, and inline theme/language/session controls.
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
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b-(length:--scoplen-border-width) border-border bg-background px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-8 shrink-0 items-center gap-2 rounded-md border-(length:--scoplen-border-width) border-border bg-raised px-3 shadow-(--scoplen-shadow-control)">
            <Mark size="1.125rem" className="text-primary" />
            <span
              lang="en"
              className={cn(
                "font-serif text-sm font-medium text-foreground",
                sessionControls && "max-[380px]:sr-only",
              )}
            >
              Scoplen
            </span>
          </div>
          <Badge variant="outline" className="hidden sm:inline-flex">
            {contextLabel}
          </Badge>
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
