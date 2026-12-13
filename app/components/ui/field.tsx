// SPDX-License-Identifier: Apache-2.0
import {
  cloneElement,
  isValidElement,
  useId,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { cn } from "~/lib/utils";

export function FieldGroup({
  className,
  ...props
}: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-slot="field-group"
      className={cn("flex flex-col gap-4", className)}
      {...props}
    />
  );
}

export function FieldSet({
  className,
  ...props
}: HTMLAttributes<HTMLFieldSetElement> & { disabled?: boolean }) {
  return (
    <fieldset
      data-slot="field-set"
      className={cn("m-0 flex flex-col gap-3 border-0 p-0", className)}
      {...props}
    />
  );
}

export function FieldLegend({
  className,
  ...props
}: HTMLAttributes<HTMLLegendElement>) {
  return (
    <legend
      data-slot="field-legend"
      className={cn("mb-1.5 p-0 text-sm font-medium text-foreground", className)}
      {...props}
    />
  );
}

export function FormField({
  label,
  hint,
  error,
  htmlFor,
  className,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  htmlFor?: string;
  className?: string;
  children: ReactNode;
}) {
  const generated = useId();
  const control = isValidElement<HTMLAttributes<HTMLElement>>(children)
    ? children
    : null;
  const id = htmlFor ?? control?.props.id ?? generated;
  const description = [
    control?.props["aria-describedby"],
    error && `${generated}-error`,
    hint && `${generated}-hint`,
  ].filter(Boolean).join(" ");
  return (
    <div
      data-slot="field"
      data-invalid={error ? "true" : undefined}
      className={cn("flex flex-col gap-1.5", className)}
    >
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      {control
        ? cloneElement(control, {
            id,
            "aria-describedby": description || undefined,
            "aria-invalid": error ? true : control.props["aria-invalid"],
          })
        : children}
      {error ? (
        <p id={`${generated}-error`} role="alert" className="m-0 text-xs text-attention">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p id={`${generated}-hint`} className="m-0 text-xs leading-relaxed text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
