import {
  PageHeaderSkeleton,
  PageSkeleton,
  TableSkeleton,
} from "@/components/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function AdminAppsLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-9 w-36 self-end" />
        <TableSkeleton columns={5} />
      </div>
    </PageSkeleton>
  );
}
