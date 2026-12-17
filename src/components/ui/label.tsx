"use client";

import type { ComponentProps } from "react";
import { Label as LabelPrimitive } from "radix-ui";

export function Label(props: ComponentProps<typeof LabelPrimitive.Root>) {
  return <LabelPrimitive.Root data-slot="label" {...props} />;
}
