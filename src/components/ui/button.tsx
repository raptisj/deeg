import type { ComponentProps } from "react";
import { LoaderCircle } from "lucide-react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva("", {
  variants: {
    variant: {
      default: "rounded-full bg-primary font-semibold text-primary-foreground disabled:opacity-50",
      outline: "rounded-full border font-semibold",
      link: "underline",
      action: "inline-flex items-center gap-1.5 py-2 font-semibold hover:underline disabled:opacity-50",
      plain: "",
    },
    size: {
      default: "px-5 py-3",
      sm: "px-4 py-2 text-sm",
      icon: "inline-flex size-11 items-center justify-center",
      auto: "",
    },
  },
  defaultVariants: { variant: "default", size: "default" },
});

type ButtonProps = ComponentProps<"button"> & VariantProps<typeof buttonVariants> & {
  asChild?: boolean;
};

export function Button({ className, variant, size, asChild, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

export function LoadingButton({
  loading,
  children,
  className,
  disabled,
  ...props
}: Omit<ButtonProps, "asChild"> & { loading: boolean }) {
  return (
    <Button
      {...props}
      className={cn("relative", className)}
      disabled={loading || disabled}
      aria-busy={loading}
    >
      <span className={cn("inline-flex items-center gap-2 align-middle", loading && "opacity-0")}>
        {children}
      </span>
      {loading && (
        <LoaderCircle
          aria-hidden
          className="absolute inset-0 m-auto size-5 animate-spin motion-reduce:[animation-duration:2s]"
        />
      )}
    </Button>
  );
}
