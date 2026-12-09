import { PageHeaderSkeleton, PageSkeleton } from "@/components/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

export default function NewMemberLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
      <Skeleton className="h-[560px] max-w-2xl rounded-xl" />
    </PageSkeleton>
  );
}
