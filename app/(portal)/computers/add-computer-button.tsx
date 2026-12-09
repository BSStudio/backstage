"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { createComputerAction } from "@/lib/actions/computers";
import type { AgentInstall } from "@/lib/agent-install";
import { ComputerForm, type ComputerFormValues } from "./computer-form";
import { InstallCommand } from "./install-command";

export function AddComputerButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [install, setInstall] = useState<AgentInstall | null>(null);

  async function create(values: ComputerFormValues) {
    const result = await createComputerAction(values);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success(`${result.data.name} hozzáadva`);
    setInstall(result.data);
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setInstall(null);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus />
          Számítógép hozzáadása
        </Button>
      </DialogTrigger>
      <DialogContent className={install ? "sm:max-w-xl" : undefined}>
        {install ? (
          <InstallCommand {...install} />
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Számítógép hozzáadása</DialogTitle>
              <DialogDescription>
                A hozzáadás után kapsz egy parancsot, amivel telepítheted rá az
                agentet.
              </DialogDescription>
            </DialogHeader>
            <ComputerForm onSubmit={create} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
