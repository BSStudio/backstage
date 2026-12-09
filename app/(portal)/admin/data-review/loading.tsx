import {
  PageHeaderSkeleton,
  PageSkeleton,
  TableSkeleton,
} from "@/components/page-skeleton";

export default function DataReviewLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
      <TableSkeleton columns={4} />
    </PageSkeleton>
  );
}
