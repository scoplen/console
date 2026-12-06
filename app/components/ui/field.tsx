// SPDX-License-Identifier: Apache-2.0
import { useId, type HTMLAttributes, type ReactNode } from "react";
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
  const id = htmlFor ?? generated;
  return (
    <div
      data-slot="field"
      data-invalid={error ? "true" : undefined}
      className={cn("flex flex-col gap-1.5", className)}
    >
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="m-0 text-xs text-attention">
          {error}
        </p>
      ) : null}
      {hint ? (
        <p className="m-0 text-xs leading-relaxed text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
