import { DataTableSkeleton } from "@/app/(portal)/members/data-table-skeleton";
import { PageHeaderSkeleton, PageSkeleton } from "@/components/page-skeleton";

export default function ArchivedLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
      <DataTableSkeleton columns={5} />
    </PageSkeleton>
  );
}
