import type { Metadata } from "next";
import { AutoRefresh } from "@/components/auto-refresh";
import { ComputerCard } from "@/components/computer-card";
import { Card } from "@/components/ui/card";
import { agentUpdateCommand } from "@/lib/agent-install";
import { COMPUTER_REFRESH_MS } from "@/lib/computers";
import { canManageComputers } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { isRdpConfigured } from "@/lib/rdp";
import { listComputers } from "@/lib/services/computers";
import { pageActor } from "@/lib/session";
import { AddComputerButton } from "./add-computer-button";
import { ComputerMenu } from "./computer-menu";
import { RdpDownloadButton } from "./rdp-download-button";

export const metadata: Metadata = { title: "Számítógépek - Backstage" };

const SECTIONS = [
  { kind: "EDITING", title: "Vágógépek" },
  { kind: "OTHER", title: "Egyéb számítógépek" },
] as const;

export default async function ComputersPage() {
  const actor = await pageActor();
  const canManage = canManageComputers(actor.role);
  const computers = await listComputers(prisma, { includePending: canManage });
  const sections = SECTIONS.map((section) => ({
    ...section,
    computers: computers.filter(({ kind }) => kind === section.kind),
  })).filter((section) => section.computers.length > 0);
  const canConnect = isRdpConfigured();

  return (
    <div className="flex flex-col gap-6">
      <AutoRefresh intervalMs={COMPUTER_REFRESH_MS} />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Számítógépek</h1>
          <p className="text-muted-foreground">
            A stúdió számítógépeinek állapota, ahogy a rajtuk futó agent
            jelenti.
          </p>
        </div>
        {canManage && <AddComputerButton />}
      </div>

      {computers.length === 0 ? (
        <Card className="p-6">
          <p className="text-muted-foreground">
            Egyik számítógépről sem érkezett még ping.
          </p>
        </Card>
      ) : (
        sections.map((section) => (
          <section key={section.kind} className="flex flex-col gap-3">
            <h2 className="text-lg font-semibold">{section.title}</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {section.computers.map((computer) => (
                <ComputerCard
                  key={computer.id}
                  computer={computer}
                  action={
                    <div className="flex items-center">
                      {canConnect && computer.kind === "EDITING" && (
                        <RdpDownloadButton
                          id={computer.id}
                          name={computer.name}
                        />
                      )}
                      {canManage && (
                        <ComputerMenu
                          computer={computer}
                          updateCommand={agentUpdateCommand()}
                        />
                      )}
                    </div>
                  }
                />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
