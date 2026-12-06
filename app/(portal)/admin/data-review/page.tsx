import type { Metadata } from "next";
import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { isEmailConfigured } from "@/lib/email/smtp";
import { canAdminister, canViewAdminArea } from "@/lib/permissions";
import prisma from "@/lib/prisma";
import { getDataReviewOverview } from "@/lib/services/data-review";
import { pageActor } from "@/lib/session";
import { formatTimestamp } from "@/types";
import { StartButton } from "./start-button";

export const metadata: Metadata = { title: "Adategyeztetés - Backstage" };

export default async function DataReviewPage() {
  const actor = await pageActor(canViewAdminArea);
  const canStart = canAdminister(actor.role);

  const { round, members } = await getDataReviewOverview(prisma, actor);
  const pending = members.filter((member) => member.pending).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Adategyeztetés</h1>
          <p className="text-muted-foreground">
            Mikor erősítették meg utoljára az aktív tagok, hogy naprakészek az
            adataik.
          </p>
          {round ? (
            <>
              <p className="text-muted-foreground text-sm">
                Utoljára elindítva: {formatTimestamp(round.startedAt)}
              </p>
              <p className="text-muted-foreground text-sm">
                {pending === 0
                  ? "Mindenki megerősítette."
                  : `${pending} tag még nem erősítette meg.`}
              </p>
            </>
          ) : (
            <p className="text-muted-foreground text-sm">
              Még nem volt adategyeztetés.
            </p>
          )}
        </div>
        {canStart ? (
          <StartButton
            recipients={members.length}
            emailConfigured={isEmailConfigured()}
          />
        ) : null}
      </div>

      <div className="rounded-md border overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Név</TableHead>
              <TableHead>Státusz</TableHead>
              <TableHead>Utoljára megerősítve</TableHead>
              <TableHead className="w-[120px]" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.length === 0 ? (
              <TableRow>
                <TableCell colSpan={4} className="h-24 text-center">
                  Nincs aktív tag.
                </TableCell>
              </TableRow>
            ) : (
              members.map((member) => (
                <TableRow key={member.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`/members/${member.id}`}
                      prefetch={false}
                      className="hover:underline"
                    >
                      {member.lastName} {member.firstName}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={member.status} />
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground whitespace-nowrap">
                    {member.dataValidatedAt
                      ? formatTimestamp(member.dataValidatedAt)
                      : "Még soha"}
                  </TableCell>
                  <TableCell>
                    {member.pending ? (
                      <Badge
                        variant="outline"
                        className="bg-amber-500/15 text-amber-600 dark:text-amber-400"
                      >
                        Függőben
                      </Badge>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
