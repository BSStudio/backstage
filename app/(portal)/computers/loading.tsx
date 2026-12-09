import { PageHeaderSkeleton, PageSkeleton } from "@/components/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

const CARDS = ["first", "second", "third"];

export default function ComputersLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-6 w-32" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {CARDS.map((key) => (
            <Skeleton key={key} className="h-48 rounded-xl" />
          ))}
        </div>
      </div>
    </PageSkeleton>
  );
}
