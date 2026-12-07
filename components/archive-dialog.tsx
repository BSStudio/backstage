"use client";

import { useId, useState } from "react";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

type ArchivedMember = {
  firstName: string;
  lastName: string;
  leadershipRole: { label: string } | null;
};

function fullName({ firstName, lastName }: ArchivedMember) {
  return `${lastName} ${firstName}`;
}

export function ArchiveDialog({
  open,
  onOpenChange,
  members,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  members: ArchivedMember[];
  onConfirm: (removeFromGoogleGroup: boolean) => void;
}) {
  const [removeFromGoogleGroup, setRemoveFromGoogleGroup] = useState(true);
  const checkboxId = useId();
  const hintId = useId();

  const plural = members.length > 1;
  const roles = members.flatMap((member) =>
    member.leadershipRole
      ? `${fullName(member)} (${member.leadershipRole.label})`
      : [],
  );

  function handleOpenChange(next: boolean) {
    if (!next) setRemoveFromGoogleGroup(true);
    onOpenChange(next);
  }

  return (
    <AlertDialog open={open} onOpenChange={handleOpenChange}>
      <AlertDialogContent className="max-h-[85vh] overflow-y-auto">
        <AlertDialogHeader>
          <AlertDialogTitle>Archiválás megerősítése</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2">
              <p>
                {plural
                  ? `Biztosan archiválod a kijelölt ${members.length} tagot?`
                  : `Biztosan archiválod a következő tagot: ${members.map(fullName)}?`}{" "}
                Az archiválás később visszavonható.
              </p>
              <ul className="list-disc space-y-1 pl-5 text-left">
                <li>
                  {plural ? "Nem tudnak" : "Nem tud"} többé belépni a stúdió
                  rendszereibe és a vágógépekre.
                </li>
                {roles.length > 0 && (
                  <li>
                    Megszűnik {roles.join(", ")} pozíciója. Újraaktiváláskor nem{" "}
                    {roles.length > 1 ? "kapják" : "kapja"} vissza
                    automatikusan.
                  </li>
                )}
                <li>
                  A honlapon {plural ? "átkerülnek" : "átkerül"} a „Dolgoztak
                  még velünk” oldalra.
                </li>
              </ul>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <Checkbox
              id={checkboxId}
              checked={removeFromGoogleGroup}
              onCheckedChange={(checked) =>
                setRemoveFromGoogleGroup(checked === true)
              }
              aria-describedby={hintId}
            />
            <Label htmlFor={checkboxId} className="font-normal">
              Törlés a Google Group levelezőlistáról is
            </Label>
          </div>
          <p id={hintId} className="text-xs text-muted-foreground">
            {plural
              ? "Amíg a listán vannak, elérik a stúdió Drive-ját és naptárát. Újraaktiváláskor nem kerülnek automatikusan vissza rá."
              : "Amíg a listán van, eléri a stúdió Drive-ját és naptárát. Újraaktiváláskor nem kerül automatikusan vissza rá."}
          </p>
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel>Mégse</AlertDialogCancel>
          <AlertDialogAction onClick={() => onConfirm(removeFromGoogleGroup)}>
            Archiválás
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
