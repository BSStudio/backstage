"use client";

import { Loader2 } from "lucide-react";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  avatarColumn,
  emailColumn,
  joinedSemesterColumn,
  leadershipRoleColumn,
  type MemberRow,
  majorColumn,
  mobileColumn,
  nameColumn,
  selectColumn,
  statusColumn,
  universityColumn,
} from "@/app/(portal)/members/columns";
import { DataTable } from "@/app/(portal)/members/data-table";
import type { MembershipStatus } from "@/app/generated/prisma/client";
import { ArchiveDialog } from "@/components/archive-dialog";
import { StatusChangeDialog } from "@/components/status-change-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  batchArchiveAction,
  batchUpdateStatusAction,
} from "@/lib/actions/members";
import { toastSync } from "@/lib/toast";
import { MEMBERSHIP_STATUS_LABELS, MEMBERSHIP_STATUSES } from "@/types";

const baseColumns = [
  avatarColumn,
  nameColumn,
  statusColumn,
  leadershipRoleColumn,
  emailColumn,
  mobileColumn,
  universityColumn,
  majorColumn,
  joinedSemesterColumn,
];

export function MembersTable({
  members,
  canManage,
}: {
  members: MemberRow[];
  canManage: boolean;
}) {
  const columns = useMemo(
    () => (canManage ? [selectColumn, ...baseColumns] : baseColumns),
    [canManage],
  );
  const [isPending, startTransition] = useTransition();
  const [pendingAction, setPendingAction] = useState<
    "status" | "archive" | null
  >(null);
  const [statusOpen, setStatusOpen] = useState(false);
  const [statusData, setStatusData] = useState<{
    status: MembershipStatus;
    members: MemberRow[];
    reset: () => void;
  } | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiveData, setArchiveData] = useState<{
    members: MemberRow[];
    reset: () => void;
  } | null>(null);

  function handleStatusConfirm() {
    if (!statusData) return;
    const { status, reset } = statusData;
    const ids = statusData.members.map((m) => m.id);
    setStatusOpen(false);
    setPendingAction("status");
    startTransition(async () => {
      try {
        const result = await batchUpdateStatusAction(ids, status);
        if (result.success) {
          toastSync(
            `${result.data.count} tag státusza módosítva`,
            result.syncErrors,
          );
        } else {
          toast.error(result.error);
        }
        reset();
      } finally {
        setPendingAction(null);
      }
    });
  }

  function handleArchiveConfirm(removeFromGoogleGroup: boolean) {
    if (!archiveData) return;
    const { reset } = archiveData;
    const ids = archiveData.members.map((m) => m.id);
    setArchiveOpen(false);
    setPendingAction("archive");
    startTransition(async () => {
      try {
        const result = await batchArchiveAction(ids, {
          removeFromGoogleGroup,
        });
        if (result.success) {
          toastSync(`${result.data.count} tag archiválva`, result.syncErrors);
        } else {
          toast.error(result.error);
        }
        reset();
      } finally {
        setPendingAction(null);
      }
    });
  }

  return (
    <>
      <DataTable
        columns={columns}
        data={members}
        initialSorting={[{ id: "status", desc: false }]}
        initialColumnVisibility={{
          leadershipRole: false,
          university: false,
          major: false,
        }}
        renderSelectionBar={
          canManage
            ? ({ selectedCount, selectedRows, resetSelection }) => (
                <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm">
                  <span className="text-muted-foreground">
                    {selectedCount} kijelölve
                  </span>
                  <div className="ml-auto flex flex-wrap gap-2">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isPending}
                        >
                          {pendingAction === "status" && (
                            <Loader2 className="mr-2 size-4 animate-spin" />
                          )}
                          Státusz módosítása
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {MEMBERSHIP_STATUSES.map((status) => (
                          <DropdownMenuItem
                            key={status}
                            onClick={() => {
                              setStatusData({
                                status,
                                members: selectedRows,
                                reset: resetSelection,
                              });
                              setStatusOpen(true);
                            }}
                          >
                            {MEMBERSHIP_STATUS_LABELS[status]}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={isPending}
                      onClick={() => {
                        setArchiveData({
                          members: selectedRows,
                          reset: resetSelection,
                        });
                        setArchiveOpen(true);
                      }}
                    >
                      {pendingAction === "archive" && (
                        <Loader2 className="mr-2 size-4 animate-spin" />
                      )}
                      Archiválás
                    </Button>
                  </div>
                </div>
              )
            : undefined
        }
      />

      {statusData && (
        <StatusChangeDialog
          open={statusOpen}
          onOpenChange={setStatusOpen}
          members={statusData.members}
          status={statusData.status}
          onConfirm={handleStatusConfirm}
        />
      )}

      <ArchiveDialog
        open={archiveOpen}
        onOpenChange={setArchiveOpen}
        members={archiveData?.members ?? []}
        onConfirm={handleArchiveConfirm}
      />
    </>
  );
}
