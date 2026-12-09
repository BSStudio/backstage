import {
  PageHeaderSkeleton,
  PageSkeleton,
  TableSkeleton,
} from "@/components/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function ShortLinksLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
      <div className="flex flex-col gap-4">
        <Skeleton className="h-9 w-28" />
        <TableSkeleton columns={6} />
      </div>
    </PageSkeleton>
  );
}
