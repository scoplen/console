// SPDX-License-Identifier: Apache-2.0
import type { Ref, TextareaHTMLAttributes } from "react";
import { cn } from "~/lib/utils";

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  ref?: Ref<HTMLTextAreaElement>;
}

export function Textarea({ className, ref, ...props }: TextareaProps) {
  return (
    <textarea
      ref={ref}
      data-slot="textarea"
      className={cn(
        "ui-input min-h-20 w-full min-w-0 px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-55",
        className,
      )}
      {...props}
    />
  );
}
