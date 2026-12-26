// SPDX-License-Identifier: Apache-2.0
import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { cn } from "~/lib/utils";

export interface ChoiceOption {
  id: string;
  label: string;
  detail?: string;
}

export function choiceIndex(
  key: string,
  index: number,
  count: number,
): number {
  if (!count) return -1;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowDown") return (index + 1 + count) % count;
  if (key === "ArrowUp") return (index - 1 + count) % count;
  return index;
}

/**
 * Custom keyboard-accessible listbox styled with Scoplen's `ui-input` and
 * popover surface tokens without runtime inline styles (`style-src 'self'`).
 */
export function ChoiceSelect({
  label,
  placeholder,
  options,
  value,
  name,
  error,
  wrap = false,
  disabled = false,
  size = "field",
  onChange,
  className,
}: {
  label: string;
  placeholder: string;
  options: ChoiceOption[];
  value: string;
  name?: string;
  error?: string;
  wrap?: boolean;
  disabled?: boolean;
  size?: "compact" | "field";
  onChange: (value: string) => void;
  className?: string;
}) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const selected = options.find((option) => option.id === value);
  const labelStyle = wrap ? "wrap-anywhere whitespace-normal" : "truncate";

  useEffect(() => {
    if (error) trigger.current?.focus();
  }, [error]);

  useEffect(() => {
    if (open) list.current?.focus();
  }, [open]);

  useEffect(() => {
    if (open) {
      list.current
        ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
        ?.scrollIntoView?.({ block: "nearest" });
    }
  }, [open, active]);

  function close() {
    setOpen(false);
    trigger.current?.focus();
  }

  function show(last = false) {
    if (disabled || !options.length) return;
    const index = options.findIndex((option) => option.id === value);
    setActive(index < 0 ? (last ? options.length - 1 : 0) : index);
    setOpen(true);
  }

  function navigate(event: KeyboardEvent<HTMLUListElement>) {
    if (["Home", "End", "ArrowDown", "ArrowUp"].includes(event.key)) {
      event.preventDefault();
      setActive(choiceIndex(event.key, active, options.length));
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (options[active]) onChange(options[active].id);
      close();
    } else if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "Tab") {
      trigger.current?.focus();
      setOpen(false);
    } else if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      const ordered = [
        ...options.slice(active + 1),
        ...options.slice(0, active + 1),
      ];
      const match = ordered.find((option) =>
        option.label
          .toLocaleLowerCase()
          .startsWith(event.key.toLocaleLowerCase()),
      );
      if (match) {
        event.preventDefault();
        setActive(options.indexOf(match));
      }
    }
  }

  return (
    <div
      className={cn("relative flex flex-col gap-1.5", className)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      {name ? <input type="hidden" name={name} value={value} disabled={disabled} /> : null}
      {label ? (
        <span id={`${id}-label`} className="text-sm font-medium text-foreground">
          {label}
        </span>
      ) : null}
      <button
        type="button"
        ref={trigger}
        disabled={disabled || !options.length}
        aria-labelledby={label ? `${id}-label ${id}-value` : `${id}-value`}
        aria-haspopup="listbox"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        aria-expanded={open && !disabled}
        aria-controls={open && !disabled ? `${id}-list` : undefined}
        onClick={() => (open ? close() : show())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            show(event.key === "ArrowUp");
          }
        }}
        className={cn(
          "flex w-full min-w-0 items-center justify-between gap-2 rounded-md text-left text-foreground",
          size === "field"
            ? "ui-input h-10 px-3 text-sm"
            : "ui-control h-8 bg-raised px-2.5 text-xs",
          wrap && (size === "field" ? "h-auto min-h-10 py-2" : "h-auto min-h-8 py-1"),
          "transition-[background-color,box-shadow] duration-(--duration-micro) hover:bg-inset disabled:cursor-not-allowed disabled:opacity-55",
        )}
      >
        <span id={`${id}-value`} className={cn("min-w-0 flex-1", labelStyle)}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          aria-hidden="true"
          className={cn(
            "size-4 shrink-0 text-muted-foreground transition-transform duration-(--duration-state) ease-(--ease-out)",
            open && !disabled && "rotate-180",
          )}
        />
      </button>
      {error ? <p id={`${id}-error`} role="alert" className="m-0 text-xs text-attention">{error}</p> : null}
      {open && !disabled ? (
        <ul
          id={`${id}-list`}
          ref={list}
          role="listbox"
          aria-labelledby={label ? `${id}-label` : undefined}
          tabIndex={-1}
          aria-activedescendant={
            options[active] ? `${id}-option-${active}` : undefined
          }
          onKeyDown={navigate}
          className="scoplen-popover absolute top-full right-0 left-0 z-50 m-0 mt-1.5 max-h-72 list-none overflow-y-auto rounded-lg border-(length:--scoplen-border-width) border-border bg-raised p-1 text-foreground shadow-(--scoplen-shadow-popover) outline-none"
        >
          {options.map((option, index) => {
            const isSelected = value === option.id;
            const isActive = index === active;
            return (
              <li
                key={option.id}
                id={`${id}-option-${index}`}
                data-index={index}
                role="option"
                aria-selected={isSelected}
                onPointerMove={() => setActive(index)}
                onClick={() => {
                  onChange(option.id);
                  close();
                }}
                className={cn(
                  "grid cursor-default grid-cols-[1rem_minmax(0,1fr)] items-start gap-2 rounded-md px-2.5 py-2 text-sm select-none",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "hover:bg-inset",
                )}
              >
                <span aria-hidden="true" className="grid size-4 place-items-center">
                  {isSelected ? <Check className="size-3.5" /> : null}
                </span>
                <span className="min-w-0">
                  <span className={cn("block font-medium", labelStyle)}>
                    {option.label}
                  </span>
                  {option.detail ? (
                    <small
                      className={cn(
                        "block text-xs",
                        labelStyle,
                        isActive
                          ? "text-primary-foreground/85"
                          : "text-muted-foreground",
                      )}
                    >
                      {option.detail}
                    </small>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
