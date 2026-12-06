"use client";

import { Check, ClipboardCheck, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useAvatar } from "@/components/avatar-context";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  confirmOwnDataAction,
  dismissDataReviewAction,
} from "@/lib/actions/data-review";
import { getInitials } from "@/lib/members";
import type { getOwnDataReview } from "@/lib/services/data-review";

type OwnDataReview = NonNullable<Awaited<ReturnType<typeof getOwnDataReview>>>;

export function DataReviewPrompt({
  review,
  autoOpen,
}: {
  review: OwnDataReview;
  autoOpen: boolean;
}) {
  const router = useRouter();
  const { avatarUrl } = useAvatar();
  const [open, setOpen] = useState(autoOpen);
  const [isPending, startTransition] = useTransition();
  const { member } = review;

  function dismiss() {
    setOpen(false);
    // A lost dismissal only means the dialog opens once more.
    dismissDataReviewAction(review.roundId).catch(() => {});
  }

  function confirm() {
    startTransition(async () => {
      const result = await confirmOwnDataAction();
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success("Adatok megerősítve");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3 text-sm md:mb-6">
        <ClipboardCheck className="size-4 shrink-0 text-primary" />
        <span className="flex-1">
          Nézd át az adataidat, és erősítsd meg, hogy naprakészek.
        </span>
        <Button size="sm" onClick={() => setOpen(true)}>
          Adataim átnézése
        </Button>
      </div>

      <Dialog
        open={open}
        onOpenChange={(next) => (next ? setOpen(true) : dismiss())}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Naprakészek az adataid?</DialogTitle>
            <DialogDescription>
              Ha minden stimmel, erősítsd meg. Ha valami megváltozott, frissítsd
              a profilodon.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center gap-3">
            <Avatar className="size-12">
              {avatarUrl ? (
                <AvatarImage
                  src={avatarUrl}
                  alt={`${member.lastName} ${member.firstName}`}
                />
              ) : null}
              <AvatarFallback>
                {getInitials(member.firstName, member.lastName)}
              </AvatarFallback>
            </Avatar>
            <span className="font-medium">
              {member.lastName} {member.firstName}
            </span>
          </div>

          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <Field label="Becenév" value={member.nickname} />
            <Field label="Email" value={member.email} />
            <Field label="Telefon" value={member.mobile} />
            <Field label="Egyetem" value={member.university} />
            <Field label="Szak" value={member.major} />
            <Field label="Szobaszám" value={member.dormRoom} />
          </dl>

          <DialogFooter>
            <Button variant="outline" asChild>
              <Link href={`/members/${member.id}?edit=1`} onClick={dismiss}>
                Módosítanom kell
              </Link>
            </Button>
            <Button disabled={isPending} onClick={confirm}>
              {isPending ? (
                <Loader2 className="mr-2 size-4 animate-spin" />
              ) : (
                <Check className="mr-2 size-4" />
              )}
              Igen, minden stimmel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Field({ label, value }: { label: string; value: string | null }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={value ? "break-all" : "text-muted-foreground/70"}>
        {value ?? "Nincs megadva"}
      </dd>
    </>
  );
}
