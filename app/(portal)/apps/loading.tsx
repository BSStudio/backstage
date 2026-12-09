import { PageHeaderSkeleton, PageSkeleton } from "@/components/page-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

const TILES = ["first", "second", "third", "fourth", "fifth", "sixth"];

export default function AppsLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {TILES.map((key) => (
          <div
            key={key}
            className="flex items-center gap-4 rounded-lg border bg-card p-4"
          >
            <Skeleton className="size-10 shrink-0 rounded-lg" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-4 w-44 max-w-full" />
              <Skeleton className="h-3 w-24" />
            </div>
          </div>
        ))}
      </div>
    </PageSkeleton>
  );
}
