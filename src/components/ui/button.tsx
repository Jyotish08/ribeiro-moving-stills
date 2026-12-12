import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "group relative overflow-hidden inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md border border-foreground/20 bg-transparent text-foreground text-sm font-medium ring-offset-background transition-colors duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:text-background focus-visible:text-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "",
        primary: "bg-foreground text-background border-foreground hover:bg-foreground/90 hover:text-background focus-visible:text-background",
        destructive: "border-destructive text-destructive hover:bg-destructive hover:text-destructive-foreground focus-visible:text-destructive-foreground",
        outline: "border-border text-foreground",
        secondary: "border-border text-foreground",
        ghost: "border-transparent text-muted-foreground hover:text-foreground hover:bg-card focus-visible:text-foreground",
        link: "border-transparent underline-offset-4 hover:underline hover:text-foreground",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-md px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, children, ...props }, ref) => {
    if (asChild) {
      return (
        <Slot className={cn(buttonVariants({ variant, size, className }))} ref={ref} {...props}>
          {children}
        </Slot>
      );
    }

    const showWipe = variant !== "ghost" && variant !== "link" && variant !== "primary";

    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        data-cursor={variant === "primary" ? "action" : undefined}
        ref={ref}
        {...props}
      >
        {showWipe && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 origin-left scale-x-0 bg-foreground transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-x-100 group-focus-visible:scale-x-100"
          />
        )}
        <span className="relative z-10 inline-flex items-center justify-center gap-2">{children}</span>
      </button>
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
