"use client";

import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { CopyField } from "@/components/copy-field";
import { useAppForm } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { createMemberAction } from "@/lib/actions/members";
import { NewMemberFormSchema } from "@/lib/services/member-schemas";
import { toastSync } from "@/lib/toast";
import type { WelcomeEmailOutcome } from "@/types";

type CreatedMember = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  username: string;
  welcomeEmail: WelcomeEmailOutcome;
};

const EMPTY_MEMBER = {
  lastName: "",
  firstName: "",
  nickname: "",
  email: "",
  mobile: "",
  university: "",
  major: "",
  dormRoom: "",
  sendWelcomeEmail: true,
};

export function NewMemberForm({
  emailConfigured,
}: {
  emailConfigured: boolean;
}) {
  const router = useRouter();
  const [created, setCreated] = useState<CreatedMember | null>(null);

  const form = useAppForm({
    defaultValues: EMPTY_MEMBER,
    validators: { onChange: NewMemberFormSchema },
    onSubmit: async ({ value }) => {
      const result = await createMemberAction(value);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toastSync("Tag hozzáadva", result.syncErrors);
      setCreated(result.data as CreatedMember);
    },
  });

  if (created) {
    return (
      <SuccessStep
        created={created}
        onAddAnother={() => {
          form.reset();
          setCreated(null);
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Új tag hozzáadása</h1>
        <p className="text-muted-foreground">
          Új tag rögzítése stúdiós-jelölt jelölt státusszal.
        </p>
      </div>

      <Card className="max-w-2xl">
        <CardContent className="px-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              form.handleSubmit();
            }}
            className="flex flex-col gap-4"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <form.AppField name="lastName">
                {(field) => (
                  <field.TextField
                    label="Vezetéknév"
                    placeholder="Kovács"
                    required
                  />
                )}
              </form.AppField>
              <form.AppField name="firstName">
                {(field) => (
                  <field.TextField
                    label="Keresztnév"
                    placeholder="János"
                    required
                  />
                )}
              </form.AppField>
            </div>
            <form.AppField name="nickname">
              {(field) => (
                <field.TextField label="Becenév" placeholder="Jani" />
              )}
            </form.AppField>
            <form.AppField name="email">
              {(field) => (
                <field.TextField
                  label="Email"
                  type="email"
                  placeholder="kovacs.janos@bsstudio.hu"
                  required
                />
              )}
            </form.AppField>
            <form.AppField name="mobile">
              {(field) => (
                <field.TextField
                  label="Telefonszám"
                  type="tel"
                  placeholder="+36 30 123 4567"
                  required
                  hint="Nemzetközi formátumban, országhívószámmal."
                />
              )}
            </form.AppField>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <form.AppField name="university">
                {(field) => (
                  <field.TextField label="Egyetem, kar" placeholder="BME-VIK" />
                )}
              </form.AppField>
              <form.AppField name="major">
                {(field) => (
                  <field.TextField
                    label="Szak"
                    placeholder="mérnökinformatikus"
                  />
                )}
              </form.AppField>
            </div>
            <form.AppField name="dormRoom">
              {(field) => (
                <field.TextField label="Szobaszám" placeholder="SCH 1308" />
              )}
            </form.AppField>
            {emailConfigured && (
              <form.AppField name="sendWelcomeEmail">
                {(field) => (
                  <field.CheckboxField label="Üdvözlőlevél küldése" />
                )}
              </form.AppField>
            )}

            <div className="flex gap-2 pt-2">
              <form.AppForm>
                <form.SubmitButton>Hozzáadás</form.SubmitButton>
              </form.AppForm>
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push("/members")}
              >
                Mégse
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function SuccessStep({
  created,
  onAddAnother,
}: {
  created: CreatedMember;
  onAddAnother: () => void;
}) {
  const router = useRouter();
  const fullName = `${created.lastName} ${created.firstName}`;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <CheckCircle2 className="size-8 text-green-600 dark:text-green-400" />
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Tag hozzáadva</h1>
          <p className="text-muted-foreground">
            {fullName} sikeresen rögzítve.
          </p>
        </div>
      </div>

      <Card className="max-w-md">
        <CardContent className="flex flex-col gap-3 px-4">
          <CopyField label="Felhasználónév" value={created.username} />
          <p className="text-sm text-muted-foreground">
            Ezzel a névvel tud belépni. A felhasználónév máshol nem jelenik meg
            — érdemes most kimásolni.
          </p>
          <p className="text-sm text-muted-foreground">
            <WelcomeEmailLine
              outcome={created.welcomeEmail}
              email={created.email}
            />
          </p>
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-2">
        <Button onClick={() => router.push(`/members/${created.id}`)}>
          Profil megnyitása
        </Button>
        <Button variant="outline" onClick={() => router.push("/members")}>
          Vissza a listához
        </Button>
        <Button variant="ghost" onClick={onAddAnother}>
          Új tag hozzáadása
        </Button>
      </div>
    </div>
  );
}

function WelcomeEmailLine({
  outcome,
  email,
}: {
  outcome: WelcomeEmailOutcome;
  email: string;
}) {
  switch (outcome) {
    case "sent":
      return <>Az üdvözlőlevelet elküldtük a {email} címre.</>;
    case "skipped":
      return <>Nem küldtünk üdvözlőlevelet — küldd el kézzel.</>;
    case "failed":
      return (
        <>
          Az üdvözlőlevél nem ment ki. A hiba a{" "}
          <Link href="/admin/sync-jobs" className="underline">
            Szinkronizáció
          </Link>{" "}
          oldalon látszik; a javítása után egy admin újra tudja küldeni.
        </>
      );
  }
}
