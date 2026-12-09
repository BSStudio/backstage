import { PageHeaderSkeleton, PageSkeleton } from "@/components/page-skeleton";

export default function AdminSectionLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
    </PageSkeleton>
  );
}
