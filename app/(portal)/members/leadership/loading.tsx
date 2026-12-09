import { PageHeaderSkeleton, PageSkeleton } from "@/components/page-skeleton";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

const CARDS = ["head", "second", "third", "fourth", "fifth", "sixth"];

export default function LeadershipLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {CARDS.map((key) => (
          <Card key={key} className="flex flex-col items-center gap-3 p-6">
            <Skeleton className="size-20 rounded-full" />
            <div className="flex flex-col items-center gap-1.5">
              <Skeleton className="h-5 w-36" />
              <Skeleton className="h-4 w-24" />
            </div>
            <div className="flex flex-col items-center gap-1.5">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-4 w-28" />
            </div>
          </Card>
        ))}
      </div>
    </PageSkeleton>
  );
}
