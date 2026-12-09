"use client";

import type { z } from "zod";
import { useAppForm } from "@/components/form";
import { COMPUTER_KIND_LABELS } from "@/lib/computers";
import { CreateComputerSchema } from "@/lib/services/computer-schemas";
import type { ComputerView } from "@/lib/services/computers";
import { COMPUTER_KINDS } from "@/types";

const KIND_OPTIONS = COMPUTER_KINDS.map((kind) => ({
  value: kind,
  label: COMPUTER_KIND_LABELS[kind],
}));

export type ComputerFormValues = z.input<typeof CreateComputerSchema>;

export function ComputerForm({
  computer,
  onSubmit,
}: {
  computer?: ComputerView;
  onSubmit: (values: ComputerFormValues) => Promise<void>;
}) {
  const defaultValues: ComputerFormValues = {
    id: computer?.id ?? "",
    name: computer?.name ?? "",
    kind: computer?.kind ?? "EDITING",
  };

  const form = useAppForm({
    defaultValues,
    validators: { onChange: CreateComputerSchema },
    onSubmit: ({ value }) => onSubmit(value),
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

      {!computer && (
        <form.AppField name="id">
          {(field) => (
            <field.TextField
              label="Azonosító"
              placeholder="nle4"
              hint="Vágógépnél ez az RDP-cím eleje. Később nem módosítható."
              required
            />
          )}
        </form.AppField>
      )}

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
        <form.SubmitButton requireChanges={Boolean(computer)}>
          {computer ? "Mentés" : "Hozzáadás"}
        </form.SubmitButton>
      </form.AppForm>
    </form>
  );
}
