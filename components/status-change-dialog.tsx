"use client";

import type { ReactNode } from "react";
import type { MembershipStatus } from "@/app/generated/prisma/client";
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
import { isAlumniStatus, MEMBERSHIP_STATUS_LABELS } from "@/types";

/** Null when the change has no effect worth pointing out. */
export function statusChangeEffects(
  from: MembershipStatus[],
  to: MembershipStatus,
): ReactNode {
  const plural = from.length > 1;
  const joinsAlumni = isAlumniStatus(to) && !from.every(isAlumniStatus);
  const leavesAlumni = !isAlumniStatus(to) && from.some(isAlumniStatus);
  const leavesContacts =
    to === "ALUMNI" && from.some((status) => status !== "ALUMNI");

  const not = <strong className="text-foreground">nem</strong>;

  if (!joinsAlumni && !leavesAlumni && !leavesContacts) return null;
  return (
    <>
      {joinsAlumni && (
        <>
          {plural ? "Felkerülnek" : "Felkerül"} az öregtagok levelezőlistájára,
          a stúdióéról pedig {not} {plural ? "kerülnek" : "kerül"} le.{" "}
        </>
      )}
      {leavesAlumni && (
        <>
          Az öregtagok levelezőlistájáról {not} {plural ? "kerülnek" : "kerül"}{" "}
          le.{" "}
        </>
      )}
      {leavesContacts && (
        <>
          {plural ? "Kikerülnek" : "Kikerül"} a telefonra szinkronizált
          névjegyek közül.
        </>
      )}
    </>
  );
}

export function StatusChangeDialog({
  open,
  onOpenChange,
  members,
  status,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  members: { firstName: string; lastName: string; status: MembershipStatus }[];
  status: MembershipStatus;
  onConfirm: () => void;
}) {
  const effects = statusChangeEffects(
    members.map((member) => member.status),
    status,
  );

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Státuszmódosítás megerősítése</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              <p>
                {members.length > 1
                  ? `A kijelölt ${members.length} tag`
                  : members.map((m) => `${m.lastName} ${m.firstName}`)}{" "}
                új státusza:{" "}
                <strong className="text-foreground">
                  {MEMBERSHIP_STATUS_LABELS[status]}
                </strong>
                .
              </p>
              {effects && <p>{effects}</p>}
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Mégse</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm}>Módosítás</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
