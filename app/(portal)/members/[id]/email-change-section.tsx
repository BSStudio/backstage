"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useAppForm } from "@/components/form";
import { Button } from "@/components/ui/button";
import {
  cancelEmailChangeAction,
  requestEmailChangeAction,
} from "@/lib/actions/email-change";
import type { ActionResult } from "@/lib/actions/result";
import type { PendingEmailChange } from "@/lib/services/email-change";
import { RequestEmailChangeSchema } from "@/lib/services/member-schemas";
import { formatTimestampTime } from "@/types";

const SENT = "Elküldtük a megerősítő levelet";

export function EmailChangeSection({
  currentEmail,
  pending,
}: {
  currentEmail: string;
  pending: PendingEmailChange | null;
}) {
  return (
    <div className="flex flex-col gap-4 px-4 pb-4">
      <div>
        <h3 className="text-sm font-medium">Email cím</h3>
        <p className="text-sm wrap-break-word text-muted-foreground">
          {currentEmail}
        </p>
      </div>
      {pending ? <PendingRequest pending={pending} /> : <RequestForm />}
    </div>
  );
}

function RequestForm() {
  const router = useRouter();

  const form = useAppForm({
    defaultValues: { email: "" },
    validators: { onChange: RequestEmailChangeSchema },
    onSubmit: async ({ value }) => {
      const result = await requestEmailChangeAction(value);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(SENT);
      router.refresh();
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        form.handleSubmit();
      }}
      className="flex flex-col gap-4"
    >
      <form.AppField name="email">
        {(field) => (
          <field.TextField
            label="Új email cím"
            type="email"
            required
            hint="Küldünk egy megerősítő linket az új címre. Amíg nem erősíted meg, a régi marad érvényben."
          />
        )}
      </form.AppField>
      <div>
        <form.AppForm>
          <form.SubmitButton size="sm" requireChanges>
            Megerősítő levél küldése
          </form.SubmitButton>
        </form.AppForm>
      </div>
    </form>
  );
}

function PendingRequest({ pending }: { pending: PendingEmailChange }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pendingAction, setPendingAction] = useState<
    "resend" | "cancel" | null
  >(null);

  function run(
    action: "resend" | "cancel",
    call: () => Promise<ActionResult>,
    success: string,
  ) {
    setPendingAction(action);
    startTransition(async () => {
      const result = await call();
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(success);
      router.refresh();
    });
  }

  const expired = pending.expiresAt <= new Date();

  return (
    <>
      <div className="text-sm">
        <p className="wrap-break-word">
          Függőben: <span className="font-medium">{pending.email}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          {expired
            ? "A link lejárt."
            : `A megerősítő linket elküldtük, ${formatTimestampTime(pending.expiresAt)}-ig érvényes.`}
        </p>
      </div>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          disabled={isPending}
          onClick={() =>
            run(
              "resend",
              () => requestEmailChangeAction({ email: pending.email }),
              SENT,
            )
          }
        >
          {isPending && pendingAction === "resend" && (
            <Loader2 className="mr-2 size-4 animate-spin" />
          )}
          Újraküldés
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={() =>
            run("cancel", cancelEmailChangeAction, "Címmódosítás visszavonva")
          }
        >
          {isPending && pendingAction === "cancel" && (
            <Loader2 className="mr-2 size-4 animate-spin" />
          )}
          Visszavonás
        </Button>
      </div>
    </>
  );
}
