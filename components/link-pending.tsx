"use client";

import { Loader2 } from "lucide-react";
import { useLinkStatus } from "next/link";
import { cn } from "@/lib/utils";

// Both read the status of the enclosing `next/link` <Link>, so they only work inside one.

export function LinkPendingSpinner({ className }: { className?: string }) {
  const { pending } = useLinkStatus();
  return (
    <Loader2
      aria-hidden
      className={cn(
        "size-4 transition-opacity",
        pending ? "animate-spin opacity-100 delay-100" : "opacity-0 duration-0",
        className,
      )}
    />
  );
}

export function LinkPendingSwap({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return (
    <span className="grid shrink-0 place-items-center">
      <span
        className={cn(
          "flex [grid-area:1/1] transition-opacity",
          pending ? "opacity-0 delay-100" : "duration-0",
        )}
      >
        {children}
      </span>
      <LinkPendingSpinner className="[grid-area:1/1]" />
    </span>
  );
}
