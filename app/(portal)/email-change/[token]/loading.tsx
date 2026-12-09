import { PageSkeleton } from "@/components/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function EmailChangeConfirmLoading() {
  return (
    <PageSkeleton>
      <Skeleton className="h-9 w-80 max-w-full" />
      <Skeleton className="h-48 max-w-2xl rounded-xl" />
    </PageSkeleton>
  );
}
