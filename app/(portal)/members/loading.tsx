import { PageHeaderSkeleton, PageSkeleton } from "@/components/page-skeleton";

export default function MembersSectionLoading() {
  return (
    <PageSkeleton>
      <PageHeaderSkeleton />
    </PageSkeleton>
  );
}
