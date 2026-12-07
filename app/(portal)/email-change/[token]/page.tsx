import type { Metadata } from "next";
import Link from "next/link";
import { BreadcrumbOverride } from "@/components/breadcrumb-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import prisma from "@/lib/prisma";
import { findEmailChangeByToken } from "@/lib/services/email-change";
import { pageActor } from "@/lib/session";
import { ConfirmForm } from "./confirm-form";

export const metadata: Metadata = {
  title: "Email cím megerősítése - Backstage",
};

export default async function ConfirmEmailChangePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const actor = await pageActor();
  const change = await findEmailChangeByToken(prisma, actor, token);

  return (
    <div className="flex flex-col gap-6">
      <BreadcrumbOverride overrides={{ [token]: "Megerősítés" }} />
      <h1 className="text-3xl font-bold tracking-tight">
        Új email cím megerősítése
      </h1>
      <Card className="max-w-2xl">
        <CardContent className="px-4">
          {change ? (
            <ConfirmForm token={token} change={change} />
          ) : (
            <div className="flex flex-col items-start gap-4">
              <p>
                A megerősítő link érvénytelen vagy lejárt, vagy egy másik
                fiókhoz tartozik.
              </p>
              <Button asChild variant="outline">
                <Link href={`/members/${actor.id}`}>Vissza a profilodra</Link>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
