"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FEATURE_GUIDE_QUERY,
  type FeatureContext,
  featureGuideHref,
  featureHighlights,
} from "@/lib/features";

export function FeatureGuide(context: FeatureContext) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const open = searchParams.get(FEATURE_GUIDE_QUERY) === "1";
  // Opened by a link rather than a DialogTrigger, so Radix has nothing to hand focus back to.
  const opener = useRef<HTMLElement | null>(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          router.replace(featureGuideHref(pathname, searchParams, false), {
            scroll: false,
          });
        }
      }}
    >
      <DialogContent
        className="max-h-[85vh] overflow-y-auto sm:max-w-lg"
        onOpenAutoFocus={() => {
          opener.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
        }}
        onCloseAutoFocus={(event) => {
          if (opener.current?.isConnected) {
            event.preventDefault();
            opener.current.focus();
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Mit tud a Backstage?</DialogTitle>
          <DialogDescription>
            Pár hasznos dolog, amiről érdemes tudni.
          </DialogDescription>
        </DialogHeader>

        <ul className="flex flex-col gap-4">
          {featureHighlights(context).map(
            ({ key, icon: Icon, title, description, href, linkLabel }) => (
              <li key={key} className="flex gap-3">
                <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
                <div className="flex flex-col gap-1">
                  <span className="text-sm font-semibold leading-tight">
                    {title}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {description}
                  </span>
                  <Link
                    href={href}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                  >
                    {linkLabel}
                    <ArrowRight className="size-3" />
                  </Link>
                </div>
              </li>
            ),
          )}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
