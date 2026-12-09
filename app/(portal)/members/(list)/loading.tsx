import { DataTableSkeleton } from "@/app/(portal)/members/data-table-skeleton";
import { PageHeaderSkeleton, PageSkeleton } from "@/components/page-skeleton";

export default function MembersLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
      <DataTableSkeleton columns={6} />
    </PageSkeleton>
  );
}
