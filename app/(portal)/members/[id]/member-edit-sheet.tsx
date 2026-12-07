"use client";

import { useSelector } from "@tanstack/react-form";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import type { MembershipStatus } from "@/app/generated/prisma/client";
import { type FieldOption, useAppForm } from "@/components/form";
import { statusChangeEffects } from "@/components/status-change-dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  assignRoleAction,
  removeRoleAction,
  updateMemberAction,
} from "@/lib/actions/members";
import {
  editMemberFormSchema,
  RoleFormSchema,
} from "@/lib/services/member-schemas";
import { toastSync } from "@/lib/toast";
import {
  hasAuthentikAccount,
  MEMBERSHIP_STATUS_LABELS,
  MEMBERSHIP_STATUSES,
} from "@/types";
import { EmailChangeSection } from "./email-change-section";
import type {
  AuthentikGroupOption,
  EmailChangeData,
  MemberData,
  RoleData,
} from "./types";

const STATUS_OPTIONS: FieldOption<MembershipStatus>[] = MEMBERSHIP_STATUSES.map(
  (status) => ({
    value: status,
    label: MEMBERSHIP_STATUS_LABELS[status],
  }),
);

type EditProps = {
  member: MemberData;
  currentRole: RoleData;
  authentikGroups: AuthentikGroupOption[];
  emailChange: EmailChangeData;
  canChangeEmail: boolean;
  canChangeStatus: boolean;
  canManageRole: boolean;
};

export function MemberEditSheet({
  open,
  onOpenChange,
  ...props
}: EditProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Tag szerkesztése</SheetTitle>
          <SheetDescription>
            {props.member.lastName} {props.member.firstName} adatainak
            módosítása.
          </SheetDescription>
        </SheetHeader>
        <EditForms {...props} onClose={() => onOpenChange(false)} />
      </SheetContent>
    </Sheet>
  );
}

function EditForms({
  member,
  currentRole,
  authentikGroups,
  emailChange,
  canChangeEmail,
  canChangeStatus,
  canManageRole,
  onClose,
}: EditProps & { onClose: () => void }) {
  const router = useRouter();
  const [isRemovingRole, startRemoveRole] = useTransition();

  const profileForm = useAppForm({
    defaultValues: {
      lastName: member.lastName,
      firstName: member.firstName,
      nickname: member.nickname ?? "",
      email: member.email,
      mobile: member.mobile ?? "",
      university: member.university ?? "",
      major: member.major ?? "",
      dormRoom: member.dormRoom ?? "",
      status: member.status,
    },
    validators: { onChange: editMemberFormSchema(member.id) },
    onSubmit: async ({ value }) => {
      const { status, email, ...profile } = value;
      const result = await updateMemberAction(member.id, {
        ...profile,
        ...(canChangeEmail ? { email } : {}),
        ...(canChangeStatus ? { status } : {}),
      });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toastSync("Adatok mentve", result.syncErrors);
      onClose();
      router.refresh();
    },
  });

  const roleForm = useAppForm({
    defaultValues: {
      label: currentRole?.label ?? "",
      // Sorted to match the order the checkbox field produces, so an unchanged
      // selection stays unchanged for the dirty check.
      authentikGroupIds: [...(currentRole?.authentikGroupIds ?? [])].sort(),
    },
    validators: { onChange: RoleFormSchema },
    onSubmit: async ({ value }) => {
      const result = await assignRoleAction(member.id, value);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toastSync("Pozíció mentve", result.syncErrors);
      onClose();
      router.refresh();
    },
  });

  const savingProfile = useSelector(
    profileForm.store,
    (state) => state.isSubmitting,
  );
  const savingRole = useSelector(roleForm.store, (state) => state.isSubmitting);
  const busy = savingProfile || savingRole || isRemovingRole;

  function handleRemoveRole() {
    startRemoveRole(async () => {
      const result = await removeRoleAction(member.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toastSync("Pozíció elvéve", result.syncErrors);
      onClose();
      router.refresh();
    });
  }

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          profileForm.handleSubmit();
        }}
        className="flex flex-col gap-4 px-4"
      >
        <div className="grid grid-cols-2 gap-4">
          <profileForm.AppField name="lastName">
            {(field) => <field.TextField label="Vezetéknév" required />}
          </profileForm.AppField>
          <profileForm.AppField name="firstName">
            {(field) => <field.TextField label="Keresztnév" required />}
          </profileForm.AppField>
        </div>
        <profileForm.AppField name="nickname">
          {(field) => <field.TextField label="Becenév" />}
        </profileForm.AppField>
        {canChangeEmail && (
          <profileForm.AppField name="email">
            {(field) => (
              <field.TextField
                label="Email"
                type="email"
                required
                hint="A Google Group listát ez nem frissíti, a régi cím marad rajta."
              />
            )}
          </profileForm.AppField>
        )}
        <profileForm.AppField name="mobile">
          {(field) => (
            <field.TextField
              label="Telefonszám"
              type="tel"
              required={hasAuthentikAccount(member.id)}
              hint="Nemzetközi formátumban, országhívószámmal: +36301234567"
            />
          )}
        </profileForm.AppField>
        <div className="grid grid-cols-2 gap-4">
          <profileForm.AppField name="university">
            {(field) => <field.TextField label="Egyetem, kar" />}
          </profileForm.AppField>
          <profileForm.AppField name="major">
            {(field) => <field.TextField label="Szak" />}
          </profileForm.AppField>
        </div>
        <profileForm.AppField name="dormRoom">
          {(field) => <field.TextField label="Szobaszám" />}
        </profileForm.AppField>

        {canChangeStatus && (
          <profileForm.AppField name="status">
            {(field) => (
              <field.SelectField
                label="Státusz"
                options={STATUS_OPTIONS}
                hint={statusChangeEffects([member.status], field.state.value)}
              />
            )}
          </profileForm.AppField>
        )}

        <SheetFooter className="mb-2">
          <profileForm.AppForm>
            <profileForm.SubmitButton disabled={busy} requireChanges>
              Mentés
            </profileForm.SubmitButton>
          </profileForm.AppForm>
        </SheetFooter>
      </form>

      {emailChange && (
        <>
          <Separator />
          <EmailChangeSection
            currentEmail={member.email}
            pending={emailChange.pending}
          />
        </>
      )}

      {canManageRole && (
        <>
          <Separator />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              roleForm.handleSubmit();
            }}
            className="flex flex-col gap-4 px-4 pb-4"
          >
            <div>
              <h3 className="text-sm font-medium">Vezetőségi pozíció</h3>
              <p className="text-xs text-muted-foreground">
                Bármilyen pozíció vezetőségi jogot ad a Backstage-en a következő
                belépéstől. A tag neve és pozíciója megjelenik a honlapon, a
                Tagok oldal „Vezetőség” részében.
              </p>
            </div>

            <roleForm.AppField name="label">
              {(field) => <field.TextField label="Pozíció neve" required />}
            </roleForm.AppField>

            {authentikGroups.length > 0 && (
              <roleForm.AppField name="authentikGroupIds">
                {(field) => (
                  <field.CheckboxGroupField
                    label="Authentik csoportok"
                    options={authentikGroups.map((group) => ({
                      value: group.authentikGroupId,
                      label: group.displayName,
                    }))}
                  />
                )}
              </roleForm.AppField>
            )}

            <div className="flex gap-2">
              <roleForm.AppForm>
                <roleForm.SubmitButton size="sm" disabled={busy} requireChanges>
                  {currentRole ? "Pozíció frissítése" : "Pozíció kiosztása"}
                </roleForm.SubmitButton>
              </roleForm.AppForm>
              {currentRole && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busy}
                    >
                      {isRemovingRole && (
                        <Loader2 className="mr-2 size-4 animate-spin" />
                      )}
                      Pozíció elvétele
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        Pozíció elvételének megerősítése
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        Biztosan elveszed {member.lastName} {member.firstName}{" "}
                        pozícióját ({currentRole.label})? A következő belépéstől
                        nem lesz vezetőségi joga a Backstage-en, és kikerül a
                        honlap „Vezetőség” részéből.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>Mégse</AlertDialogCancel>
                      <AlertDialogAction onClick={handleRemoveRole}>
                        Pozíció elvétele
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          </form>
        </>
      )}
    </>
  );
}
