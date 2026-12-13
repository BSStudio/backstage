"use client";

import {
  EllipsisVertical,
  Loader2,
  Pencil,
  RefreshCw,
  Terminal,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CopyField } from "@/components/copy-field";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  deleteComputerAction,
  issueInstallCodeAction,
  updateComputerAction,
} from "@/lib/actions/computers";
import type { AgentInstall } from "@/lib/agent-install";
import type { ComputerView } from "@/lib/services/computers";
import { ComputerForm, type ComputerFormValues } from "./computer-form";
import { InstallCommand } from "./install-command";

export function ComputerMenu({
  computer,
  updateCommand,
}: {
  computer: ComputerView;
  updateCommand: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [install, setInstall] = useState<AgentInstall | null>(null);
  const [installing, setInstalling] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [isIssuing, startIssuing] = useTransition();
  const [isDeleting, startDeleting] = useTransition();

  const { id, name } = computer;

  async function update(values: ComputerFormValues) {
    const result = await updateComputerAction(id, {
      name: values.name,
      kind: values.kind,
    });
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success(`${result.data.name} módosítva`);
    setEditing(false);
    router.refresh();
  }

  function issueInstallCode() {
    startIssuing(async () => {
      const result = await issueInstallCodeAction(id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      setInstall(result.data);
      setInstalling(true);
    });
  }

  function confirmDelete() {
    startDeleting(async () => {
      const result = await deleteComputerAction(id);
      setDeleting(false);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(`${name} törölve`);
      router.refresh();
    });
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`${name} – további műveletek`}
            disabled={isIssuing}
          >
            {isIssuing ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <EllipsisVertical className="size-4" />
            )}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onClick={() => setEditing(true)}>
            <Pencil />
            Szerkesztés
          </DropdownMenuItem>
          <DropdownMenuItem onClick={issueInstallCode}>
            <Terminal />
            Telepítőparancs
          </DropdownMenuItem>
          {computer.lastSeenAt && (
            <DropdownMenuItem onClick={() => setUpdating(true)}>
              <RefreshCw />
              Agent frissítése
            </DropdownMenuItem>
          )}
          <DropdownMenuItem
            variant="destructive"
            onClick={() => setDeleting(true)}
          >
            <Trash2 />
            Törlés
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogContent aria-describedby={undefined}>
          <DialogHeader>
            <DialogTitle>{name} szerkesztése</DialogTitle>
          </DialogHeader>
          <ComputerForm computer={computer} onSubmit={update} />
        </DialogContent>
      </Dialog>

      <Dialog open={installing} onOpenChange={setInstalling}>
        <DialogContent className="sm:max-w-xl">
          {install && <InstallCommand {...install} />}
        </DialogContent>
      </Dialog>

      <Dialog open={updating} onOpenChange={setUpdating}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Agent frissítése: {name}</DialogTitle>
            <DialogDescription>
              Illeszd be ezt a parancsot a számítógépen egy rendszergazdaként
              indított Windows PowerShellbe. Nem jár le, bármelyik gépen újra
              futtatható.
            </DialogDescription>
          </DialogHeader>
          <CopyField label="Frissítőparancs" value={updateCommand} multiline />
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Törlés megerősítése</AlertDialogTitle>
            <AlertDialogDescription>
              A(z) {name} lekerül a listáról, és a rajta futó agent nem tud
              többé pingelni. Ha vissza akarod tenni, az agentet is újra kell
              telepíteni.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Mégse</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeleting}
              onClick={(event) => {
                event.preventDefault();
                confirmDelete();
              }}
            >
              {isDeleting ? "Törlés…" : "Törlés"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
