"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { useAppForm } from "@/components/form";
import { confirmEmailChangeAction } from "@/lib/actions/email-change";
import type { ConfirmableEmailChange } from "@/lib/services/email-change";
import { toastSync } from "@/lib/toast";

export function ConfirmForm({
  token,
  change: { email, currentEmail, lists },
}: {
  token: string;
  change: ConfirmableEmailChange;
}) {
  const router = useRouter();
  const [isLeaving, startLeaving] = useTransition();

  const form = useAppForm({
    defaultValues: {
      addNewToGroup: lists !== null,
      removeOldFromGroup: false,
    },
    onSubmit: async ({ value }) => {
      const result = await confirmEmailChangeAction(token, value);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toastSync("Email cím módosítva", result.syncErrors);
      startLeaving(() => router.replace(`/members/${result.data.memberId}`));
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        form.handleSubmit();
      }}
      className="flex flex-col gap-6"
    >
      <p>
        Az email címed erre változik:{" "}
        <span className="font-medium wrap-break-word">{email}</span>
      </p>

      {lists && (
        <div className="flex flex-col gap-3">
          <h2 className="font-medium">
            {lists.alumni
              ? `Levelezőlisták (${lists.main}, ${lists.alumni})`
              : `Levelezőlista (${lists.main})`}
          </h2>
          <form.AppField name="addNewToGroup">
            {(field) => (
              <field.CheckboxField label="Az új cím kerüljön fel a stúdió levelezőlistájára" />
            )}
          </form.AppField>
          <form.AppField name="removeOldFromGroup">
            {(field) => (
              <field.CheckboxField
                label={`A régi cím (${currentEmail}) kerüljön le róla`}
              />
            )}
          </form.AppField>
          <div className="text-xs text-muted-foreground">
            <p>
              A lista ad hozzáférést a stúdió Google Drive-jához és naptárához
              is.
            </p>
            {lists.alumni && (
              <p>
                Öregtagként a stúdió listája mellett az öregtagokén is rajta
                vagy, ezért a beállítás mindkettőre vonatkozik.
              </p>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col items-start gap-3">
        <p className="text-muted-foreground">
          Lehet, hogy az új címedet máshol csak azután látod, hogy
          kijelentkezel, majd újra belépsz.
        </p>
        <form.AppForm>
          <form.SubmitButton disabled={isLeaving}>
            Megerősítés
          </form.SubmitButton>
        </form.AppForm>
      </div>
    </form>
  );
}
