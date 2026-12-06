"use client";

import { ClipboardCheck, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { startDataReviewAction } from "@/lib/actions/data-review";
import { toastSync } from "@/lib/toast";

export function StartButton({
  recipients,
  emailConfigured,
}: {
  recipients: number;
  emailConfigured: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  function handleConfirm() {
    startTransition(async () => {
      const result = await startDataReviewAction();
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toastSync(
        result.data.sent > 0
          ? `Adategyeztetés elindítva, ${result.data.sent} levél kiment`
          : "Adategyeztetés elindítva",
        result.syncErrors,
      );
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <>
      <Button disabled={isPending} onClick={() => setOpen(true)}>
        {isPending ? (
          <Loader2 className="mr-2 size-4 animate-spin" />
        ) : (
          <ClipboardCheck className="mr-2 size-4" />
        )}
        Adategyeztetés indítása
      </Button>

      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Adategyeztetés indítása</AlertDialogTitle>
            <AlertDialogDescription>
              {emailConfigured
                ? `${recipients} tag kap levelet, és belépés után mindegyiküknek újra meg kell erősítenie az adatait, akkor is, ha korábban már megtette.`
                : "A levélküldés nincs beállítva, ezért levél nem megy ki, de belépés után így is mindenkinek újra meg kell erősítenie az adatait, akkor is, ha korábban már megtette."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Mégse</AlertDialogCancel>
            <AlertDialogAction
              disabled={isPending}
              onClick={(event) => {
                event.preventDefault();
                handleConfirm();
              }}
            >
              {isPending ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  {emailConfigured ? "Levelek küldése…" : "Indítás…"}
                </>
              ) : (
                "Indítás"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
