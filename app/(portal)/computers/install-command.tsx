import { CopyField } from "@/components/copy-field";
import {
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { AgentInstall } from "@/lib/agent-install";
import { INSTALL_CODE_VALID_MINUTES } from "@/lib/computers";

export function InstallCommand({ name, command }: AgentInstall) {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <DialogHeader>
        <DialogTitle>Agent telepítése: {name}</DialogTitle>
        <DialogDescription>
          Illeszd be ezt a parancsot a számítógépen egy rendszergazdaként
          indított Windows PowerShellbe. Egyszer használható,{" "}
          {INSTALL_CODE_VALID_MINUTES} percig érvényes.
        </DialogDescription>
      </DialogHeader>
      <CopyField label="Telepítőparancs" value={command} multiline />
    </div>
  );
}
