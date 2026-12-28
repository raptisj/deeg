"use client";

import { Check, ChevronDown } from "lucide-react";
import { Select } from "radix-ui";
import { cn } from "@/lib/utils";

type MenuSelectProps = {
  id?: string;
  "aria-label"?: string;
  className?: string;
  value: string;
  options: { value: string; label: string }[];
  placeholder?: string;
  disabled?: boolean;
  onValueChange: (value: string) => void;
};

export function MenuSelect({
  id, "aria-label": ariaLabel, className, options, placeholder, ...props
}: MenuSelectProps) {
  return (
    <Select.Root {...props}>
      <Select.Trigger
        id={id}
        aria-label={ariaLabel}
        className={cn(
          "flex h-12 w-full items-center justify-between gap-2 rounded-lg border bg-card px-3 text-left hover:border-primary/40 disabled:opacity-50 [&>span:first-child]:truncate",
          className,
        )}
      >
        <Select.Value placeholder={placeholder} />
        <Select.Icon asChild>
          <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Content
          position="popper"
          sideOffset={4}
          className="z-50 max-h-[var(--radix-select-content-available-height)] w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border bg-card shadow-md"
        >
          <Select.Viewport className="p-1">
            {options.map(({ value, label }) => (
              <Select.Item
                key={value}
                value={value}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-2 wrap-anywhere text-sm outline-none data-highlighted:bg-background data-[state=checked]:font-semibold"
              >
                <Select.ItemText>{label}</Select.ItemText>
                <Select.ItemIndicator>
                  <Check className="size-4" />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Viewport>
        </Select.Content>
      </Select.Portal>
    </Select.Root>
  );
}
