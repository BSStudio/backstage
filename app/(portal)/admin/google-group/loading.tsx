import {
  PageHeaderSkeleton,
  PageSkeleton,
  TableSkeleton,
} from "@/components/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function GoogleGroupLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
      <TableSkeleton columns={5} />
      <div className="flex flex-col gap-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <TableSkeleton columns={3} rows={4} />
      </div>
    </PageSkeleton>
  );
}
