// SPDX-License-Identifier: Apache-2.0
import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "~/components/ui/button";
import { useLocale } from "~/lib/locale";

export interface ModalDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  closeLabel: string;
  mark?: ReactNode;
  wide?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}

/**
 * Native `<dialog>` modal matching `scoplen/client`'s overlay tokens without
 * inline style injection (`style-src 'self'` CSP safe).
 */
export function ModalDialog({
  open,
  onOpenChange,
  title,
  description,
  closeLabel,
  mark,
  wide,
  children,
  footer,
}: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open) {
      if (!dialog.open) {
        if (typeof dialog.showModal === "function") dialog.showModal();
        else dialog.setAttribute("open", "");
        if (content.current) content.current.scrollTop = 0;
      }
    } else if (dialog.open) {
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
    }
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="scoplen-dialog flex-col open:flex"
      data-wide={wide ? "true" : undefined}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onOpenChange(false);
      }}
      onClick={(event) => {
        if (event.target === ref.current) onOpenChange(false);
      }}
    >
      <div
        ref={content}
        role="region"
        aria-labelledby={titleId}
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto focus-visible:-outline-offset-3"
      >
        <div className="flex items-start gap-3.5 px-6 pt-5">
          {mark ? (
            <span aria-hidden="true" className="-mt-0.5 shrink-0 text-primary">
              {mark}
            </span>
          ) : null}
          <div className="min-w-0 flex-1">
            <h2 id={titleId} className="ui-display m-0 text-lg wrap-anywhere">
              {title}
            </h2>
            {description ? (
              <p
                id={descId}
                className="mt-1 mb-0 text-sm wrap-anywhere text-muted-foreground"
              >
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label={closeLabel}
            title={closeLabel}
            onClick={() => onOpenChange(false)}
            className="-mr-2 grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors duration-(--duration-micro) hover:bg-inset hover:text-foreground"
          >
            <X aria-hidden="true" className="size-4" />
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
      </div>
      {footer ? (
        <div className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-border bg-inset/35 px-6 py-4">
          {footer}
        </div>
      ) : null}
    </dialog>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  cancelLabel,
  onConfirm,
  busy,
  destructive,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  busy?: boolean;
  destructive?: boolean;
}) {
  const { t } = useLocale();
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) cancelRef.current?.focus();
  }, [open]);

  return (
    <ModalDialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      closeLabel={t("Close", "关闭")}
      footer={
        <>
          <Button
            ref={cancelRef}
            variant="ghost"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={destructive ? "destructive" : "primary"}
            busy={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="select-text text-sm leading-relaxed text-foreground">
        {body}
      </div>
    </ModalDialog>
  );
}

/**
 * Imperative confirmation hook preserving existing workflow cancellation semantics
 * (e.g. unsaved invitation password or leaving unconfirmed receipts).
 */
export function useConfirmation() {
  const { t } = useLocale();
  const [prompt, setPrompt] = useState<{ text: string; action: string }>();
  const resolveRef = useRef<((value: boolean) => void) | undefined>(undefined);

  useEffect(() => () => resolveRef.current?.(false), []);

  function close(value: boolean) {
    resolveRef.current?.(value);
    resolveRef.current = undefined;
    setPrompt(undefined);
  }

  const confirm = (text: string, action = t("Continue", "继续")) =>
    new Promise<boolean>((accept) => {
      resolveRef.current?.(false);
      resolveRef.current = accept;
      setPrompt({ text, action });
    });

  return {
    confirm,
    dialog: (
      <ConfirmDialog
        open={Boolean(prompt)}
        onOpenChange={(open) => {
          if (!open) close(false);
        }}
        title={t("Review this action", "确认此操作")}
        body={<p className="m-0 wrap-anywhere whitespace-break-spaces">{prompt?.text}</p>}
        cancelLabel={t("Cancel", "取消")}
        confirmLabel={prompt?.action ?? ""}
        destructive
        onConfirm={() => close(true)}
      />
    ),
  };
}
