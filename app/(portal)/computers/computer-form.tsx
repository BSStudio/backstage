"use client";

import { toast } from "sonner";
import { useAppForm } from "@/components/form";
import { updateComputerAction } from "@/lib/actions/computers";
import { COMPUTER_KIND_LABELS } from "@/lib/computers";
import { ComputerFormSchema } from "@/lib/services/computer-schemas";
import type { ComputerView } from "@/lib/services/computers";
import { COMPUTER_KINDS } from "@/types";

const KIND_OPTIONS = COMPUTER_KINDS.map((kind) => ({
  value: kind,
  label: COMPUTER_KIND_LABELS[kind],
}));

export function ComputerForm({
  computer,
  onDone,
}: {
  computer: ComputerView;
  onDone: () => void;
}) {
  const form = useAppForm({
    defaultValues: { name: computer.name, kind: computer.kind },
    validators: { onChange: ComputerFormSchema },
    onSubmit: async ({ value }) => {
      const result = await updateComputerAction(computer.id, value);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success(`${result.data.name} módosítva`);
      onDone();
    },
  });

  return (
    <form
      className="flex min-w-0 flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        form.handleSubmit();
      }}
    >
      <form.AppField name="name">
        {(field) => <field.TextField label="Név" required />}
      </form.AppField>

      <form.AppField name="kind">
        {(field) => (
          <field.SelectField
            label="Típus"
            options={KIND_OPTIONS}
            hint="Az egyéb számítógépeknél nincs RDP, és nem látszik, hogy szabadok-e."
          />
        )}
      </form.AppField>

      <form.AppForm>
        <form.SubmitButton requireChanges>Mentés</form.SubmitButton>
      </form.AppForm>
    </form>
  );
}
