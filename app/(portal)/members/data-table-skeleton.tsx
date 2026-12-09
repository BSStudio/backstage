import { TableSkeleton } from "@/components/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export function DataTableSkeleton({ columns }: { columns: number }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Skeleton className="h-9 w-full sm:max-w-sm" />
        <Skeleton className="h-8 w-28 sm:ml-auto" />
      </div>
      <TableSkeleton columns={columns} />
    </div>
  );
}
