import {
  PageHeaderSkeleton,
  PageSkeleton,
  TableSkeleton,
} from "@/components/page-skeleton";

export default function SyncJobsLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
      <TableSkeleton columns={8} />
    </PageSkeleton>
  );
}
